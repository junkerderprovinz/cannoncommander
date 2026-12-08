package preview

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"image"
	"image/jpeg"
	"io"
	"os"

	exif "github.com/dsoprea/go-exif/v3"
	exifcommon "github.com/dsoprea/go-exif/v3/common"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/ffmpeg"
	"github.com/junkerderprovinz/cannoncommander/backend/pkg/indexing/iteminfo"
	"github.com/kovidgoyal/imaging"
	"github.com/kovidgoyal/imaging/prism/meta/autometa"
)

// maxPixels sits just above the 102 megapixels of the largest common camera
// sensors. A decoder allocates what the header states, 420 MB here at four
// bytes a pixel, however small the file is.
const maxPixels = 105_000_000

// ErrTooManyPixels means an image states a size too large to decode for a preview.
var ErrTooManyPixels = errors.New("the image has too many pixels for a preview")

// checkPixels reads the size r states and puts r back where it was. A header
// that cannot be read is left to the decoder, which reads it the same way.
func checkPixels(r io.ReadSeeker) error {
	start, err := r.Seek(0, io.SeekCurrent)
	if err != nil {
		return err
	}
	cfg, _, cfgErr := image.DecodeConfig(r)
	if _, err := r.Seek(start, io.SeekStart); err != nil {
		return err
	}
	if cfgErr == nil && int64(cfg.Width)*int64(cfg.Height) > maxPixels {
		return ErrTooManyPixels
	}
	return nil
}

// maxTIFFPixels is the largest TIFF ffmpeg draws, above the 218 megapixels of
// a stitched panorama. ffmpeg decodes it in its own process, so the app never
// holds those pixels.
const maxTIFFPixels = 260_000_000

// Fits reports whether the picture at path may be decoded for a preview. A
// file above LargeFileSizeThreshold qualifies when its header states no more
// than maxPixels, or maxTIFFPixels for a TIFF ffmpeg can draw, because the
// pixels decide what decoding takes, not the bytes.
func Fits(path string, size int64) bool {
	if size <= iteminfo.LargeFileSizeThreshold {
		return true
	}
	f, err := os.Open(path)
	if err != nil {
		return false
	}
	defer f.Close()
	cfg, format, err := image.DecodeConfig(f)
	if err != nil {
		return false
	}
	limit := int64(maxPixels)
	if format == "tiff" && ffmpeg.Get() != nil {
		limit = maxTIFFPixels
	}
	return int64(cfg.Width)*int64(cfg.Height) <= limit
}

// firstFrame decodes the first frame of an animation and reports whether r
// holds one. imaging decodes all frames, and a few megabytes of well compressed
// frames fill gigabytes although each stays below maxPixels.
func firstFrame(r io.ReadSeeker) (img image.Image, animated bool, err error) {
	start, err := r.Seek(0, io.SeekCurrent)
	if err != nil {
		return nil, false, err
	}
	md, _, mdErr := autometa.Load(r)
	if _, err := r.Seek(start, io.SeekStart); err != nil {
		return nil, false, err
	}
	if mdErr != nil || md == nil || !md.HasFrames {
		return nil, false, nil
	}
	// The standard decoders stop after one frame, but none reads an animated WebP.
	if md.Format == imaging.WEBP {
		return nil, true, ErrUnsupportedFormat
	}
	img, _, err = image.Decode(r)
	if err != nil {
		return nil, true, fmt.Errorf("failed to decode image: %w", err)
	}
	return img, true, nil
}

// configureImagingParallelism limits kovidgoyal/imaging to one thread per resize.
// Concurrent preview jobs are capped separately by imageSem.
func configureImagingParallelism() {
	imaging.SetMaxProcs(1)
}

// previewDecodeOpts returns decode options tuned for thumbnails: skip ICC/sRGB conversion
// (not needed for previews) and optionally apply EXIF orientation.
func previewDecodeOpts(autoOrient bool) []imaging.DecodeOption {
	opts := []imaging.DecodeOption{imaging.ColorSpace(imaging.NO_CHANGE_OF_COLORSPACE)}
	if autoOrient {
		opts = append(opts, imaging.AutoOrientation(true))
	}
	return opts
}

// Format is an image file format.
/*
ENUM(
jpeg
png
gif
tiff
bmp
heic
webp
pbm
pgm
ppm
pam
)
*/
type Format int

func (x Format) toImaging() imaging.Format {
	switch x {
	case FormatJpeg:
		return imaging.JPEG
	case FormatPng:
		return imaging.PNG
	case FormatGif:
		return imaging.GIF
	case FormatTiff:
		return imaging.TIFF
	case FormatBmp:
		return imaging.BMP
	case FormatHeic:
		return imaging.JPEG
	case FormatWebp:
		return imaging.WEBP
	case FormatPbm:
		return imaging.PBM
	case FormatPgm:
		return imaging.PGM
	case FormatPpm:
		return imaging.PPM
	case FormatPam:
		return imaging.PAM
	default:
		return imaging.JPEG
	}
}

// encodable reports whether a preview can be written in this format: imaging
// encodes it and browsers draw it. webp and the netpbm formats are
// decode-only and browsers draw no TIFF, so previews for them are JPEG.
func (x Format) encodable() bool {
	switch x {
	case FormatJpeg, FormatPng, FormatGif, FormatBmp:
		return true
	default:
		return false
	}
}

// drawable reports whether browsers draw this format, so that a small file
// can be its own preview.
func (x Format) drawable() bool {
	return x.encodable() || x == FormatWebp
}

/*
ENUM(
high
medium
low
)
*/
type Quality int

func (x Quality) resampleFilter() imaging.ResampleFilter {
	switch x {
	case QualityHigh:
		// Use CatmullRom instead of Lanczos - faster with similar quality for thumbnails
		return imaging.CatmullRom
	case QualityMedium:
		return imaging.Box
	case QualityLow:
		return imaging.NearestNeighbor
	default:
		return imaging.Box
	}
}

// jpegQuality returns JPEG quality (1-100) based on Quality setting
func (x Quality) jpegQuality() int {
	switch x {
	case QualityHigh:
		return 85 // Good quality, faster than 95+
	case QualityMedium:
		return 75 // Balanced quality/speed
	case QualityLow:
		return 65 // Lower quality, faster encoding
	default:
		return 75
	}
}

/*
ENUM(
fit
fill
)
*/
type ResizeMode int

func (s *Service) FormatFromExtension(ext string) (Format, error) {
	// heic is not supported by imaging, so we return FormatHeic
	switch ext {
	case ".heic", ".heif":
		return FormatHeic, nil
	}

	format, err := imaging.FormatFromExtension(ext)
	if err != nil {
		return -1, ErrUnsupportedFormat
	}
	switch format {
	case imaging.JPEG:
		return FormatJpeg, nil
	case imaging.PNG:
		return FormatPng, nil
	case imaging.GIF:
		return FormatGif, nil
	case imaging.TIFF:
		return FormatTiff, nil
	case imaging.BMP:
		return FormatBmp, nil
	case imaging.WEBP:
		return FormatWebp, nil
	case imaging.PBM:
		return FormatPbm, nil
	case imaging.PGM:
		return FormatPgm, nil
	case imaging.PPM:
		return FormatPpm, nil
	case imaging.PAM:
		return FormatPam, nil
	default:
		return -1, ErrUnsupportedFormat
	}
}

type ResizeOptions struct {
	Width       int
	Height      int
	Format      Format
	ResizeMode  ResizeMode
	Quality     Quality
	JpegQuality int // JPEG encoding quality (1-100), 0 means use Quality default
}

// ResizeWithSize resizes an image with file size information for appropriate semaphore selection.
// Resize runs synchronously so the image semaphore accurately bounds concurrent CPU work.
// A detached goroutine would return on ctx cancellation while still decoding/resizing,
// defeating the semaphore and piling up orphaned work that causes preview timeouts under load.
func (s *Service) ResizeWithSize(ctx context.Context, in io.ReadSeeker, out io.Writer, fileSize int64, opts ResizeOptions) error {
	if ctx.Err() != nil {
		return ctx.Err()
	}
	err := s.resizeWithSize(in, out, fileSize, opts)
	if ctx.Err() != nil {
		return ctx.Err()
	}
	return err
}

func (s *Service) resizeWithSize(in io.ReadSeeker, out io.Writer, fileSize int64, opts ResizeOptions) error {
	// Set defaults
	if opts.ResizeMode == 0 {
		opts.ResizeMode = ResizeModeFit
	}
	if opts.Quality == 0 {
		opts.Quality = QualityMedium
	}
	if opts.JpegQuality == 0 {
		opts.JpegQuality = opts.Quality.jpegQuality()
	}

	// Skip format detection - format is already known (FormatJpeg from CreatePreviewFromReaderWithSize)
	// This avoids unnecessary I/O and DecodeConfig issues with corrupted files
	var wrappedReader io.Reader = in
	var err error

	// HEIC has no encoder and webp/netpbm are decode-only in imaging; fall back
	// to JPEG so preview generation does not fail with ErrUnsupportedFormat.
	if !opts.Format.encodable() {
		opts.Format = FormatJpeg
	}
	// Ensure JPEG quality is set based on quality setting
	if opts.JpegQuality == 0 {
		opts.JpegQuality = opts.Quality.jpegQuality()
	}

	// Try to use embedded EXIF thumbnail for JPEGs (only for low quality to keep it simple)
	if opts.Format == FormatJpeg && opts.Quality == QualityLow {
		thm, newWrappedReader, errThm := getEmbeddedThumbnail(wrappedReader)
		wrappedReader = newWrappedReader
		if errThm == nil && len(thm) > 0 {
			_, err = out.Write(thm)
			if err == nil {
				return nil
			}
		}
	}

	if err := checkPixels(in); err != nil {
		return err
	}

	img, animated, err := firstFrame(in)
	if err != nil {
		return err
	}
	if !animated {
		// Decode the image - try imaging library first, fall back to format-specific decoder if it fails
		img, err = imaging.Decode(wrappedReader, previewDecodeOpts(true)...)
		if err != nil {
			// Imaging library failed, try format-specific standard decoder as fallback
			// Reset reader if possible
			if seeker, ok := wrappedReader.(io.Seeker); ok {
				_, _ = seeker.Seek(0, io.SeekStart)
			}

			// Use format-specific decoder (more reliable than image.Decode auto-detection)
			if opts.Format == FormatJpeg {
				img, err = jpeg.Decode(wrappedReader)
				if err != nil {
					// Return error with JPEG-specific terms so FFmpeg fallback can catch it
					return fmt.Errorf("failed to decode image: %w", err)
				}
			} else {
				// For other formats, try auto-detection
				img, _, err = image.Decode(wrappedReader)
				if err != nil {
					return fmt.Errorf("failed to decode image: %w", err)
				}
			}
		}
	}

	// Skip resize in Fit mode when the image is already within target dimensions.
	// Fill mode may still need to upscale or crop to reach the target size.
	bounds := img.Bounds()
	if opts.ResizeMode != ResizeModeFill && bounds.Dx() <= opts.Width && bounds.Dy() <= opts.Height {
		if opts.Format == FormatJpeg {
			return jpeg.Encode(out, img, &jpeg.Options{Quality: opts.JpegQuality})
		}
		return imaging.Encode(out, img, opts.Format.toImaging())
	}

	resampleFilter := opts.Quality.resampleFilter()
	switch opts.ResizeMode {
	case ResizeModeFill:
		img = imaging.Fill(img, opts.Width, opts.Height, imaging.Center, resampleFilter)
	case ResizeModeFit:
		fallthrough
	default:
		img = imaging.Fit(img, opts.Width, opts.Height, resampleFilter)
	}

	// Encode
	if opts.Format == FormatJpeg {
		return jpeg.Encode(out, img, &jpeg.Options{Quality: opts.JpegQuality})
	}
	return imaging.Encode(out, img, opts.Format.toImaging())
}

// applyOrientationToPreviewBytes applies EXIF orientation to image bytes using the imaging library.
// orientation is the EXIF orientation label (e.g. "Rotate 90 CW", "Horizontal (normal)").
// Returns rotated JPEG bytes or the original bytes on error/unknown orientation. No FFmpeg required.
func applyOrientationToPreviewBytes(imageBytes []byte, orientation string) []byte {
	if len(imageBytes) < 100 {
		return imageBytes
	}
	if checkPixels(bytes.NewReader(imageBytes)) != nil {
		return imageBytes
	}
	img, err := imaging.Decode(bytes.NewReader(imageBytes), previewDecodeOpts(false)...)
	if err != nil {
		return imageBytes
	}
	var out image.Image
	switch orientation {
	case "Rotate 90 CW", "Right-top", "6":
		out = imaging.Rotate270(img)
	case "Rotate 180", "Bottom-right", "3":
		out = imaging.Rotate180(img)
	case "Rotate 270 CW", "Left-bottom", "8":
		out = imaging.Rotate90(img)
	case "Mirror horizontal", "Top-right", "2":
		out = imaging.FlipH(img)
	case "Mirror vertical", "Bottom-left", "4":
		out = imaging.FlipV(img)
	case "Mirror horizontal and rotate 270 CW", "Right-bottom", "7":
		out = imaging.Transverse(img)
	case "Mirror horizontal and rotate 90 CW", "Left-top", "5":
		out = imaging.Transpose(img)
	case "Horizontal (normal)", "Top-left", "1", "":
		return imageBytes
	default:
		return imageBytes
	}
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, out, &jpeg.Options{Quality: 80}); err != nil {
		return imageBytes
	}
	return buf.Bytes()
}

func getEmbeddedThumbnail(in io.Reader) ([]byte, io.Reader, error) {
	// Optimize memory: only read enough bytes for EXIF parsing (max 64KB)
	// EXIF data is typically in the first 64KB of JPEG files
	const maxExifSize = 0xffff // 64KB

	var headerBuf []byte
	var wrappedReader io.Reader

	// Check if reader is seekable - if so, we can peek and seek back (most efficient)
	if seeker, ok := in.(io.Seeker); ok {
		originalPos, err := seeker.Seek(0, io.SeekCurrent)
		if err == nil {
			// Use buffer pool for temporary storage
			buf := getBuffer()
			defer putBuffer(buf)

			// Read just the header
			limitedReader := io.LimitReader(in, maxExifSize)
			_, readErr := buf.ReadFrom(limitedReader)
			if readErr == nil || readErr == io.EOF {
				// Copy to permanent storage for EXIF parsing
				headerBuf = make([]byte, buf.Len())
				copy(headerBuf, buf.Bytes())
				// Seek back to start for main processing
				_, _ = seeker.Seek(originalPos, io.SeekStart)
				wrappedReader = in
			} else {
				// Read error - cannot extract thumbnail, return error to fall back to full decode
				_, _ = seeker.Seek(originalPos, io.SeekStart)
				return nil, in, fmt.Errorf("failed to read header for thumbnail extraction: %w", readErr)
			}
		} else {
			// Seek failed - cannot extract thumbnail without seeking, return error to fall back to full decode
			return nil, in, fmt.Errorf("reader is not seekable, cannot extract thumbnail")
		}
	} else {
		// Non-seekable reader - cannot extract thumbnail without loading entire file
		// Return error to fall back to full decode rather than loading everything into memory
		return nil, in, fmt.Errorf("reader is not seekable, cannot extract thumbnail without loading entire file")
	}

	// Try to find EXIF header
	offsets := []int{12, 30}

	var offset int
	var exifErr error
	for _, offset = range offsets {
		if offset < len(headerBuf) {
			if _, exifErr = exif.ParseExifHeader(headerBuf[offset:]); exifErr == nil {
				break
			}
		}
	}

	if exifErr != nil {
		return nil, wrappedReader, exifErr
	}

	im, err := exifcommon.NewIfdMappingWithStandard()
	if err != nil {
		return nil, wrappedReader, err
	}

	_, index, err := exif.Collect(im, exif.NewTagIndex(), headerBuf[offset:])
	if err != nil {
		return nil, wrappedReader, err
	}

	ifd := index.RootIfd.NextIfd()
	if ifd == nil {
		return nil, wrappedReader, exif.ErrNoThumbnail
	}

	thm, err := ifd.Thumbnail()
	return thm, wrappedReader, err
}
