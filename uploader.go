package main

import (
	"bytes"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"mime"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"github.com/egoist/mygo"
)

type UploadRequest struct {
	NotePath      string `json:"notePath"`
	FileName      string `json:"fileName"`
	MimeType      string `json:"mimeType"`
	DataBase64    string `json:"dataBase64"`
	LocalFilePath string `json:"localFilePath"`
}

type UploadResult struct {
	URL      string `json:"url"`
	Markdown string `json:"markdown"`
	FileName string `json:"fileName"`
	IsVideo  bool   `json:"isVideo"`
	Provider string `json:"provider"`
}

type UploadService struct{}

var slugRe = regexp.MustCompile(`[^a-zA-Z0-9._-]+`)

func (u UploadService) PickAndUploadAttachment(notePath string) ([]UploadResult, error) {
	paths, err := mygo.Dialog.Open(mygo.OpenDialogOptions{
		Parent:      getMainWindow(),
		Title:       trDialog("Upload Image or Video Attachment", "上传图片或视频附件", "上傳圖片或影片附件", "画像・動画をアップロード", "이미지 또는 비디오 업로드"),
		ButtonLabel: trDialog("Upload", "上传", "上傳", "アップロード", "업로드"),
		Multiple:    true,
		Filters: []mygo.FileFilter{
			{Name: "Media", Extensions: []string{"png", "jpg", "jpeg", "gif", "webp", "svg", "avif", "mp4", "webm", "mov", "m4v", "mp3", "wav", "pdf"}},
			{Name: "All", Extensions: []string{"*"}},
		},
	})
	if err != nil || len(paths) == 0 {
		return []UploadResult{}, err
	}
	out := make([]UploadResult, 0, len(paths))
	for _, p := range paths {
		res, uerr := u.UploadFile(UploadRequest{NotePath: notePath, FileName: filepath.Base(p), LocalFilePath: p})
		if uerr != nil {
			return out, uerr
		}
		out = append(out, res)
	}
	return out, nil
}

func s3ConfigByProvider(cfg UploadConfig) (string, S3Config, bool) {
	m := map[string]struct {
		n string
		c S3Config
	}{"bitiful": {"Bitiful", cfg.Bitiful}, "r2": {"Cloudflare R2", cfg.R2}, "s3": {"S3", cfg.S3}}
	v, ok := m[cfg.Provider]
	return v.n, v.c, ok
}

func (UploadService) UploadFile(req UploadRequest) (UploadResult, error) {
	cfg, fileName := settingsStore.Load().Upload, sanitizeFileName(req.FileName)
	var data []byte
	var err error
	if req.LocalFilePath != "" {
		if data, err = os.ReadFile(req.LocalFilePath); err != nil {
			return UploadResult{}, err
		}
		if req.FileName == "" {
			fileName = sanitizeFileName(filepath.Base(req.LocalFilePath))
		}
	} else if req.DataBase64 != "" {
		raw := req.DataBase64
		if idx := strings.IndexByte(raw, ','); idx >= 0 {
			raw = raw[idx+1:]
		}
		if data, err = base64.StdEncoding.DecodeString(raw); err != nil {
			return UploadResult{}, err
		}
	} else {
		return UploadResult{}, fmt.Errorf("empty upload payload")
	}

	ext := strings.ToLower(filepath.Ext(fileName))
	mimeType := req.MimeType
	if mimeType == "" {
		if mimeType = mime.TypeByExtension(ext); mimeType == "" {
			mimeType = http.DetectContentType(data)
		}
	}
	isVideo := strings.HasPrefix(strings.ToLower(mimeType), "video/") || ext == ".mp4" || ext == ".webm" || ext == ".mov" || ext == ".m4v" || ext == ".ogv"

	var u string
	if _, s3c, ok := s3ConfigByProvider(cfg); ok {
		u, err = uploadViaS3(s3c, fileName, mimeType, data)
	} else if cfg.Provider == "picgo" {
		u, err = uploadViaPicGo(cfg.PicGoURL, fileName, data)
	} else if cfg.Provider == "upic" {
		u, err = uploadViaUPic(cfg.UPicPath, fileName, data)
	} else {
		u, err = saveLocalAttachment(cfg.AssetsDir, req.NotePath, fileName, data)
	}
	if err != nil {
		return UploadResult{}, err
	}
	md := fmt.Sprintf("![%s](%s)", strings.TrimSuffix(fileName, filepath.Ext(fileName)), u)
	if isVideo {
		md = fmt.Sprintf(`<video controls preload="metadata" src="%s" style="max-width:100%%;border-radius:10px;"></video>`, u)
	} else if ext == ".mp3" || ext == ".wav" || ext == ".m4a" || ext == ".ogg" {
		md = fmt.Sprintf(`<audio controls src="%s"></audio>`, u)
	}
	return UploadResult{URL: u, Markdown: md, FileName: fileName, IsVideo: isVideo, Provider: cfg.Provider}, nil
}

func orDefault(v, def string) string {
	if s := strings.TrimSpace(v); s != "" {
		return s
	}
	return def
}

func (UploadService) TestUploadConnection(cfg UploadConfig) (string, error) {
	if label, c, ok := s3ConfigByProvider(cfg); ok {
		if strings.TrimSpace(c.Endpoint) == "" || strings.TrimSpace(c.Bucket) == "" || strings.TrimSpace(c.AccessKey) == "" || strings.TrimSpace(c.SecretKey) == "" {
			return "", fmt.Errorf("%s requires Endpoint, Bucket, Access Key, and Secret Key", label)
		}
		return fmt.Sprintf("%s configured (%s)", label, c.Bucket), nil
	}
	switch cfg.Provider {
	case "local":
		return fmt.Sprintf("Local storage ready (./%s/)", orDefault(cfg.AssetsDir, "assets")), nil
	case "picgo":
		u, err := url.Parse(strings.TrimSpace(cfg.PicGoURL))
		if err != nil || u.Host == "" {
			return "", fmt.Errorf("invalid PicGo URL")
		}
		resp, err := (&http.Client{Timeout: 3 * time.Second}).Get(fmt.Sprintf("%s://%s/heartbeat", u.Scheme, u.Host))
		if err != nil {
			return "", fmt.Errorf("cannot reach PicGo at %s", u.Host)
		}
		_ = resp.Body.Close()
		return fmt.Sprintf("PicGo reachable at %s", u.Host), nil
	case "upic":
		cli := orDefault(cfg.UPicPath, "/Applications/uPic.app/Contents/MacOS/uPic")
		if _, err := os.Stat(cli); err != nil {
			return "", fmt.Errorf("uPic not found at %s", cli)
		}
		return fmt.Sprintf("uPic found at %s", cli), nil
	default:
		return "", fmt.Errorf("unknown provider: %s", cfg.Provider)
	}
}

func saveLocalAttachment(assetsDir, notePath, fileName string, data []byte) (string, error) {
	assetsDir, baseDir := orDefault(assetsDir, "assets"), filepath.Dir(notePath)
	if notePath == "" || baseDir == "." {
		if s := settingsStore.Load(); len(s.Folders) > 0 {
			baseDir = s.Folders[0]
		} else {
			home, _ := os.UserHomeDir()
			baseDir = filepath.Join(home, "Documents", "MDown")
		}
	}
	targetDir := filepath.Join(baseDir, assetsDir)
	if err := os.MkdirAll(targetDir, 0o755); err != nil {
		return "", err
	}
	stamped := fmt.Sprintf("%s-%s", time.Now().Format("20060102-150405"), fileName)
	return fmt.Sprintf("./%s/%s", assetsDir, stamped), os.WriteFile(filepath.Join(targetDir, stamped), data, 0o644)
}

func withTempFile(name string, data []byte, fn func(string) (string, error)) (string, error) {
	dir, err := os.MkdirTemp("", "mdown-*")
	if err != nil {
		return "", err
	}
	defer os.RemoveAll(dir)
	p := filepath.Join(dir, name)
	if err := os.WriteFile(p, data, 0o600); err != nil {
		return "", err
	}
	return fn(p)
}

func uploadViaPicGo(endpoint, fileName string, data []byte) (string, error) {
	return withTempFile(fileName, data, func(tmpPath string) (string, error) {
		payload, _ := json.Marshal(map[string][]string{"list": {tmpPath}})
		resp, err := (&http.Client{Timeout: 30 * time.Second}).Post(orDefault(endpoint, "http://127.0.0.1:36677/upload"), "application/json", bytes.NewReader(payload))
		if err != nil {
			return "", err
		}
		defer resp.Body.Close()
		body, _ := io.ReadAll(resp.Body)
		var parsed struct {
			Success bool     `json:"success"`
			Result  []string `json:"result"`
			Message string   `json:"message"`
		}
		if json.Unmarshal(body, &parsed) != nil || !parsed.Success || len(parsed.Result) == 0 {
			return "", fmt.Errorf("PicGo failed: %s", parsed.Message)
		}
		return parsed.Result[0], nil
	})
}

func uploadViaUPic(cli, fileName string, data []byte) (string, error) {
	return withTempFile(fileName, data, func(tmpPath string) (string, error) {
		out, err := exec.Command(orDefault(cli, "/Applications/uPic.app/Contents/MacOS/uPic"), "-u", tmpPath, "-o", "url").CombinedOutput()
		if err != nil {
			return "", fmt.Errorf("uPic failed: %s", strings.TrimSpace(string(out)))
		}
		lines := strings.Split(strings.TrimSpace(string(out)), "\n")
		for i := len(lines) - 1; i >= 0; i-- {
			if l := strings.TrimSpace(lines[i]); strings.HasPrefix(l, "http://") || strings.HasPrefix(l, "https://") {
				return l, nil
			}
		}
		return "", fmt.Errorf("uPic returned no URL")
	})
}

func uploadViaS3(cfg S3Config, fileName, mimeType string, data []byte) (string, error) {
	if cfg.Endpoint == "" || cfg.Bucket == "" || cfg.AccessKey == "" || cfg.SecretKey == "" {
		return "", fmt.Errorf("incomplete S3 credentials")
	}
	region, now := orDefault(cfg.Region, "us-east-1"), time.Now().UTC()
	objectKey := fmt.Sprintf("%s/%d-%s", now.Format("2006/01"), now.UnixMilli(), fileName)
	if prefix := strings.Trim(strings.TrimSpace(cfg.PathPrefix), "/"); prefix != "" {
		objectKey = prefix + "/" + objectKey
	}
	ep := strings.TrimRight(strings.TrimSpace(cfg.Endpoint), "/")
	if !strings.HasPrefix(ep, "http://") && !strings.HasPrefix(ep, "https://") {
		ep = "https://" + ep
	}
	u, err := url.Parse(ep)
	if err != nil || u.Host == "" {
		return "", fmt.Errorf("invalid endpoint URL")
	}
	encodedKey := awsURIEncodePath(objectKey)
	host, canonicalURI := cfg.Bucket+"."+u.Host, "/"+encodedKey
	if cfg.ForcePathStyle {
		host, canonicalURI = u.Host, "/"+awsURIEncode(cfg.Bucket)+"/"+encodedKey
	}
	reqURL := fmt.Sprintf("%s://%s%s", u.Scheme, host, canonicalURI)
	amzDate, dateStamp, payloadHash := now.Format("20060102T150405Z"), now.Format("20060102"), sha256Hex(data)
	headers := fmt.Sprintf("content-type:%s\nhost:%s\nx-amz-content-sha256:%s\nx-amz-date:%s\n", mimeType, host, payloadHash, amzDate)
	signed, scope := "content-type;host;x-amz-content-sha256;x-amz-date", fmt.Sprintf("%s/%s/s3/aws4_request", dateStamp, region)
	creq := strings.Join([]string{"PUT", canonicalURI, "", headers, signed, payloadHash}, "\n")
	sts := strings.Join([]string{"AWS4-HMAC-SHA256", amzDate, scope, sha256Hex([]byte(creq))}, "\n")
	kSign := hmacSHA256(hmacSHA256(hmacSHA256(hmacSHA256([]byte("AWS4"+cfg.SecretKey), dateStamp), region), "s3"), "aws4_request")
	sig := hex.EncodeToString(hmacSHA256(kSign, sts))

	req, err := http.NewRequest(http.MethodPut, reqURL, bytes.NewReader(data))
	if err != nil {
		return "", err
	}
	for k, v := range map[string]string{
		"Content-Type": mimeType, "Host": host, "x-amz-content-sha256": payloadHash, "x-amz-date": amzDate,
		"Authorization": fmt.Sprintf("AWS4-HMAC-SHA256 Credential=%s/%s, SignedHeaders=%s, Signature=%s", cfg.AccessKey, scope, signed, sig),
	} {
		req.Header.Set(k, v)
	}
	resp, err := (&http.Client{Timeout: 60 * time.Second}).Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		b, _ := io.ReadAll(io.LimitReader(resp.Body, 512))
		return "", fmt.Errorf("upload HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(b)))
	}
	if d := strings.TrimRight(strings.TrimSpace(cfg.CustomDomain), "/"); d != "" {
		if !strings.HasPrefix(d, "http://") && !strings.HasPrefix(d, "https://") {
			d = "https://" + d
		}
		return d + "/" + encodedKey, nil
	}
	return reqURL, nil
}

func awsURIEncode(s string) string {
	const hx = "0123456789ABCDEF"
	var out strings.Builder
	for i := 0; i < len(s); i++ {
		if c := s[i]; (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '-' || c == '_' || c == '.' || c == '~' {
			out.WriteByte(c)
		} else {
			out.WriteByte('%')
			out.WriteByte(hx[c>>4])
			out.WriteByte(hx[c&15])
		}
	}
	return out.String()
}

func awsURIEncodePath(p string) string {
	parts := strings.Split(p, "/")
	for i, part := range parts {
		parts[i] = awsURIEncode(part)
	}
	return strings.Join(parts, "/")
}

func sha256Hex(b []byte) string { h := sha256.Sum256(b); return hex.EncodeToString(h[:]) }
func hmacSHA256(key []byte, data string) []byte {
	h := hmac.New(sha256.New, key)
	h.Write([]byte(data))
	return h.Sum(nil)
}

func sanitizeFileName(name string) string {
	base := filepath.Base(strings.TrimSpace(strings.ReplaceAll(name, `\`, "/")))
	if base == "." || base == ".." || base == "/" {
		base = ""
	}
	rawExt := filepath.Ext(base)
	ext := strings.Trim(slugRe.ReplaceAllString(rawExt, ""), "-.")
	stem := strings.Trim(slugRe.ReplaceAllString(strings.TrimSuffix(base, rawExt), "-"), "-.")
	for strings.Contains(stem, "..") {
		stem = strings.ReplaceAll(stem, "..", ".")
	}
	if stem = strings.Trim(stem, "-."); stem == "" && ext == "" {
		return fmt.Sprintf("attachment-%d.png", time.Now().Unix())
	} else if stem == "" {
		stem = "attachment"
	}
	if ext != "" {
		return stem + "." + strings.ToLower(ext)
	}
	return stem
}
