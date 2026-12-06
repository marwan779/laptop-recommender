package slack

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"strings"
)

// Template IDs supported for Slack Block Kit notifications.
const (
	TemplateScraperFinished       = "scraper_finished"
	TemplateScraperBatch          = "scraper_batch"
	TemplateFeedbackAlert         = "feedback_alert"
	TemplatePriceAlert            = "price_alert"
	TemplateProsConsAlert         = "pros_cons_alert"
	TemplateCatalogAwaitingReview = "catalog_awaiting_review"
)

// ErrUnknownTemplate is returned when template_id does not match a registered Slack template.
var ErrUnknownTemplate = errors.New("unknown slack template")

// BuildFromTemplate renders a Slack Block Kit Message for templateID.
func BuildFromTemplate(templateID string, raw json.RawMessage) (Message, error) {
	switch strings.ToLower(strings.TrimSpace(templateID)) {
	case TemplateScraperFinished:
		return buildScraperFinished(raw)
	case TemplateScraperBatch:
		return buildScraperBatch(raw)
	case TemplateFeedbackAlert:
		return buildFeedbackAlert(raw)
	case TemplatePriceAlert:
		return buildPriceAlert(raw)
	case TemplateProsConsAlert:
		return buildProsConsAlert(raw)
	case TemplateCatalogAwaitingReview:
		return buildCatalogAwaitingReview(raw)
	default:
		return Message{}, fmt.Errorf("%w: %s", ErrUnknownTemplate, templateID)
	}
}

// BuildGeneric builds a Block Kit message from generic title/message/severity/fields.
func BuildGeneric(title, message, severity string, fields map[string]string) Message {
	headerText := strings.TrimSpace(title)
	if headerText == "" {
		headerText = "Lappick Notification"
	}
	if sev := strings.ToUpper(strings.TrimSpace(severity)); sev != "" {
		headerText = fmt.Sprintf("[%s] %s", sev, headerText)
	}

	fallback := headerText
	if strings.TrimSpace(message) != "" {
		fallback += " — " + truncate(strings.TrimSpace(message), 200)
	}

	blocks := []any{
		headerBlock(headerText),
	}
	if strings.TrimSpace(message) != "" {
		blocks = append(blocks, sectionTextBlock(escapeMrkdwn(truncate(strings.TrimSpace(message), 600))))
	}
	if len(fields) > 0 {
		var mrkdwnFields []any
		for k, v := range fields {
			mrkdwnFields = append(mrkdwnFields, mrkdwnField(fmt.Sprintf("*%s:*\n%s", escapeMrkdwn(k), escapeMrkdwn(v))))
		}
		blocks = append(blocks, sectionFieldsBlock(mrkdwnFields))
	}

	return Message{Text: fallback, Blocks: blocks}
}

// --- 1. Scraper Finished ---

type ScraperFinishedData struct {
	TargetName      string   `json:"target_name"`
	TargetType      string   `json:"target_type"`
	Status          string   `json:"status"`
	Mode            string   `json:"mode"`
	ScrapedCount    int      `json:"scraped_count"`
	SkippedCount    int      `json:"skipped_count"`
	DurationSeconds float64  `json:"duration_seconds"`
	LatestPointers  []string `json:"latest_pointers"`
	ErrorMessage    string   `json:"error_message"`
}

func buildScraperFinished(raw json.RawMessage) (Message, error) {
	var d ScraperFinishedData
	if err := json.Unmarshal(raw, &d); err != nil {
		return Message{}, err
	}
	statusUpper := strings.ToUpper(strings.TrimSpace(d.Status))
	if statusUpper == "" {
		statusUpper = "UNKNOWN"
	}
	header := fmt.Sprintf("Scraper Finished: %s (%s)", d.TargetName, statusUpper)
	fallback := fmt.Sprintf("%s | scraped=%d skipped=%d duration=%.1fs",
		header, d.ScrapedCount, d.SkippedCount, d.DurationSeconds)

	blocks := []any{
		headerBlock(header),
		sectionFieldsBlock([]any{
			mrkdwnField(fmt.Sprintf("*Target:*\n%s (%s / %s)", escapeMrkdwn(d.TargetName), escapeMrkdwn(d.TargetType), escapeMrkdwn(d.Mode))),
			mrkdwnField(fmt.Sprintf("*Status:*\n%s", escapeMrkdwn(statusUpper))),
			mrkdwnField(fmt.Sprintf("*Items:*\n%d scraped / %d skipped", d.ScrapedCount, d.SkippedCount)),
			mrkdwnField(fmt.Sprintf("*Duration:*\n%.1fs", d.DurationSeconds)),
		}),
	}
	if strings.TrimSpace(d.ErrorMessage) != "" {
		blocks = append(blocks, sectionTextBlock(fmt.Sprintf("*Error:*\n%s", escapeMrkdwn(truncate(d.ErrorMessage, 500)))))
	}
	if len(d.LatestPointers) > 0 {
		limit := min(len(d.LatestPointers), 3)
		pointers := strings.Join(d.LatestPointers[:limit], ", ")
		blocks = append(blocks, contextBlock(fmt.Sprintf("Latest pointers: %s", escapeMrkdwn(truncate(pointers, 200)))))
	}
	return Message{Text: fallback, Blocks: blocks}, nil
}

// --- 2. Scraper Batch ---

type ScraperBatchData struct {
	BatchType       string                `json:"batch_type"`
	Status          string                `json:"status"`
	TotalTargets    int                   `json:"total_targets"`
	TotalScraped    int                   `json:"total_scraped"`
	TotalSkipped    int                   `json:"total_skipped"`
	DurationSeconds float64               `json:"duration_seconds"`
	Targets         []ScraperFinishedData `json:"targets"`
}

func buildScraperBatch(raw json.RawMessage) (Message, error) {
	var d ScraperBatchData
	if err := json.Unmarshal(raw, &d); err != nil {
		return Message{}, err
	}
	statusUpper := strings.ToUpper(strings.TrimSpace(d.Status))
	if statusUpper == "" {
		statusUpper = "UNKNOWN"
	}
	header := fmt.Sprintf("Scraper Batch (%s): %s", d.BatchType, statusUpper)
	fallback := fmt.Sprintf("%s | targets=%d scraped=%d skipped=%d duration=%.1fs",
		header, d.TotalTargets, d.TotalScraped, d.TotalSkipped, d.DurationSeconds)

	blocks := []any{
		headerBlock(header),
		sectionFieldsBlock([]any{
			mrkdwnField(fmt.Sprintf("*Batch Type:*\n%s", escapeMrkdwn(d.BatchType))),
			mrkdwnField(fmt.Sprintf("*Status:*\n%s", escapeMrkdwn(statusUpper))),
			mrkdwnField(fmt.Sprintf("*Targets / Items:*\n%d targets / %d scraped", d.TotalTargets, d.TotalScraped)),
			mrkdwnField(fmt.Sprintf("*Duration:*\n%.1fs", d.DurationSeconds)),
		}),
	}
	if len(d.Targets) > 0 {
		limit := min(len(d.Targets), 10)
		lines := make([]string, 0, limit)
		for _, t := range d.Targets[:limit] {
			lines = append(lines, fmt.Sprintf("• *%s*: %s (%d scraped, %d skipped)",
				escapeMrkdwn(t.TargetName), escapeMrkdwn(t.Status), t.ScrapedCount, t.SkippedCount))
		}
		blocks = append(blocks, sectionTextBlock(strings.Join(lines, "\n")))
	}
	return Message{Text: fallback, Blocks: blocks}, nil
}

// --- 3. Feedback Alert ---

type FeedbackAlertData struct {
	EventType           string `json:"event_type"`
	ReportID            string `json:"report_id"`
	Category            string `json:"category"`
	Status              string `json:"status"`
	Title               string `json:"title"`
	Description         string `json:"description"`
	ReporterEmail       string `json:"reporter_email"`
	LaptopTitleSnapshot string `json:"laptop_title_snapshot"`
	PageURL             string `json:"page_url"`
	AdminNotes          string `json:"admin_notes"`
}

func buildFeedbackAlert(raw json.RawMessage) (Message, error) {
	var d FeedbackAlertData
	if err := json.Unmarshal(raw, &d); err != nil {
		return Message{}, err
	}
	header := fmt.Sprintf("New Feedback Report (%s)", d.Category)
	if strings.EqualFold(d.EventType, "REVIEWED") {
		header = fmt.Sprintf("Feedback Report Updated (%s)", d.Status)
	}
	reporter := strings.TrimSpace(d.ReporterEmail)
	if reporter == "" {
		reporter = "Guest"
	}
	laptop := strings.TrimSpace(d.LaptopTitleSnapshot)
	if laptop == "" {
		laptop = "General / Site-wide"
	}
	fallback := fmt.Sprintf("%s: %s [%s]", header, d.Title, reporter)

	blocks := []any{
		headerBlock(header),
		sectionTextBlock(fmt.Sprintf("*%s*\n%s", escapeMrkdwn(truncate(d.Title, 200)), escapeMrkdwn(truncate(d.Description, 600)))),
		sectionFieldsBlock([]any{
			mrkdwnField(fmt.Sprintf("*Category:*\n%s", escapeMrkdwn(d.Category))),
			mrkdwnField(fmt.Sprintf("*Status:*\n%s", escapeMrkdwn(d.Status))),
			mrkdwnField(fmt.Sprintf("*Reporter:*\n%s", escapeMrkdwn(reporter))),
			mrkdwnField(fmt.Sprintf("*Laptop:*\n%s", escapeMrkdwn(truncate(laptop, 120)))),
		}),
	}
	if strings.TrimSpace(d.AdminNotes) != "" {
		blocks = append(blocks, sectionTextBlock(fmt.Sprintf("*Admin Notes:*\n%s", escapeMrkdwn(truncate(strings.TrimSpace(d.AdminNotes), 400)))))
	}
	if strings.TrimSpace(d.PageURL) != "" {
		blocks = append(blocks, contextBlock(fmt.Sprintf("Report ID: `%s` | Page: %s", d.ReportID, escapeMrkdwn(truncate(strings.TrimSpace(d.PageURL), 200)))))
	}
	return Message{Text: fallback, Blocks: blocks}, nil
}

// --- 4. Price Alert ---

type PriceAlertData struct {
	FullName      string   `json:"full_name"`
	CanonicalID   string   `json:"canonical_id"`
	LaptopTitle   string   `json:"laptop_title"`
	ChangeType    string   `json:"change_type"`
	OldPriceEgp   *float64 `json:"old_price_egp"`
	NewPriceEgp   *float64 `json:"new_price_egp"`
	CheapestStore string   `json:"cheapest_store"`
	InStock       bool     `json:"in_stock"`
}

func buildPriceAlert(raw json.RawMessage) (Message, error) {
	var d PriceAlertData
	if err := json.Unmarshal(raw, &d); err != nil {
		return Message{}, err
	}
	store := strings.TrimSpace(d.CheapestStore)
	if store == "" {
		store = "Unknown store"
	}
	oldPrice := formatOptionalPrice(d.OldPriceEgp)
	newPrice := formatOptionalPrice(d.NewPriceEgp)
	header := fmt.Sprintf("Price Alert (%s): %s", d.ChangeType, d.LaptopTitle)
	fallback := fmt.Sprintf("%s | %s -> %s at %s", header, oldPrice, newPrice, store)

	stockText := "No"
	if d.InStock {
		stockText = "Yes"
	}

	blocks := []any{
		headerBlock(header),
		sectionFieldsBlock([]any{
			mrkdwnField(fmt.Sprintf("*Change:*\n%s", escapeMrkdwn(d.ChangeType))),
			mrkdwnField(fmt.Sprintf("*Store:*\n%s", escapeMrkdwn(store))),
			mrkdwnField(fmt.Sprintf("*Price:*\n%s → %s", oldPrice, newPrice)),
			mrkdwnField(fmt.Sprintf("*In Stock:*\n%s", stockText)),
		}),
		contextBlock(fmt.Sprintf("Laptop: `%s` | Subscriber: %s", escapeMrkdwn(d.CanonicalID), escapeMrkdwn(d.FullName))),
	}
	return Message{Text: fallback, Blocks: blocks}, nil
}

// --- 5. Pros/Cons Alert ---

type ProsConsAlertData struct {
	SuggestionID        string `json:"suggestion_id"`
	CanonicalID         string `json:"canonical_id"`
	LaptopTitleSnapshot string `json:"laptop_title_snapshot"`
	PointType           string `json:"point_type"`
	OriginalText        string `json:"original_text"`
	OwnershipNote       string `json:"ownership_note"`
	SubmitterEmail      string `json:"submitter_email"`
}

func buildProsConsAlert(raw json.RawMessage) (Message, error) {
	var d ProsConsAlertData
	if err := json.Unmarshal(raw, &d); err != nil {
		return Message{}, err
	}
	laptop := strings.TrimSpace(d.LaptopTitleSnapshot)
	if laptop == "" {
		laptop = d.CanonicalID
	}
	header := fmt.Sprintf("New Community %s Suggestion", d.PointType)
	fallback := fmt.Sprintf("%s for %s [%s]", header, laptop, d.SubmitterEmail)

	blocks := []any{
		headerBlock(header),
		sectionTextBlock(fmt.Sprintf("*Suggested %s:*\n%s", escapeMrkdwn(d.PointType), escapeMrkdwn(truncate(d.OriginalText, 500)))),
		sectionFieldsBlock([]any{
			mrkdwnField(fmt.Sprintf("*Laptop:*\n%s", escapeMrkdwn(truncate(laptop, 120)))),
			mrkdwnField(fmt.Sprintf("*Submitter:*\n%s", escapeMrkdwn(d.SubmitterEmail))),
		}),
	}
	if strings.TrimSpace(d.OwnershipNote) != "" {
		blocks = append(blocks, sectionTextBlock(fmt.Sprintf("*Ownership Note:*\n%s", escapeMrkdwn(truncate(d.OwnershipNote, 300)))))
	}
	blocks = append(blocks, contextBlock(fmt.Sprintf("Suggestion ID: `%s` | Canonical ID: `%s`", d.SuggestionID, escapeMrkdwn(d.CanonicalID))))
	return Message{Text: fallback, Blocks: blocks}, nil
}

// --- 6. Catalog Awaiting Admin Review ---

type CatalogAwaitingReviewData struct {
	BatchID         string  `json:"batch_id"`
	S3Bucket        string  `json:"s3_bucket"`
	S3Key           string  `json:"s3_key"`
	FileURL         string  `json:"file_url,omitempty"`
	TotalLaptops    int     `json:"total_laptops"`
	DurationSeconds float64 `json:"duration_seconds"`
	PointersCount   int     `json:"pointers_count"`
}

func buildCatalogAwaitingReview(raw json.RawMessage) (Message, error) {
	var d CatalogAwaitingReviewData
	if err := json.Unmarshal(raw, &d); err != nil {
		return Message{}, err
	}
	if strings.TrimSpace(d.S3Key) == "" {
		return Message{}, errors.New("catalog_awaiting_review requires s3_key")
	}
	header := "Catalog Ready for Admin Audit"
	fallback := fmt.Sprintf("%s | batch=%s laptops=%d s3_key=%s", header, d.BatchID, d.TotalLaptops, d.S3Key)

	s3URI := d.S3Key
	if strings.TrimSpace(d.S3Bucket) != "" {
		s3URI = fmt.Sprintf("s3://%s/%s", strings.TrimSpace(d.S3Bucket), strings.TrimLeft(d.S3Key, "/"))
	}

	blocks := []any{
		headerBlock(header),
		sectionTextBlock("A scraped catalog batch finished processing and is *paused awaiting admin review*. Download, audit/edit if needed, and trigger ingestion from the Admin Console."),
		sectionFieldsBlock([]any{
			mrkdwnField(fmt.Sprintf("*Batch ID:*\n`%s`", escapeMrkdwn(d.BatchID))),
			mrkdwnField(fmt.Sprintf("*Laptops:*\n%d", d.TotalLaptops)),
			mrkdwnField(fmt.Sprintf("*Pointers:*\n%d", d.PointersCount)),
			mrkdwnField(fmt.Sprintf("*Scrape Duration:*\n%.1fs", d.DurationSeconds)),
		}),
		sectionTextBlock(fmt.Sprintf("*S3 File Key:*\n`%s`", escapeMrkdwn(s3URI))),
	}
	if fileURL := strings.TrimSpace(d.FileURL); fileURL != "" {
		blocks = append(blocks, sectionTextBlock(fmt.Sprintf("*File URL:*\n<%s|Download / Inspect Staged JSON>", escapeMrkdwn(fileURL))))
	}
	return Message{Text: fallback, Blocks: blocks}, nil
}

// --- Block Kit & Formatting Helpers ---

func headerBlock(text string) map[string]any {
	return map[string]any{
		"type": "header",
		"text": map[string]any{
			"type":  "plain_text",
			"text":  truncate(text, 150),
			"emoji": false,
		},
	}
}

func sectionTextBlock(mrkdwn string) map[string]any {
	return map[string]any{
		"type": "section",
		"text": map[string]any{
			"type": "mrkdwn",
			"text": mrkdwn,
		},
	}
}

func sectionFieldsBlock(fields []any) map[string]any {
	return map[string]any{
		"type":   "section",
		"fields": fields,
	}
}

func mrkdwnField(text string) map[string]any {
	return map[string]any{
		"type": "mrkdwn",
		"text": text,
	}
}

func contextBlock(mrkdwn string) map[string]any {
	return map[string]any{
		"type": "context",
		"elements": []any{
			map[string]any{
				"type": "mrkdwn",
				"text": mrkdwn,
			},
		},
	}
}

func escapeMrkdwn(v string) string {
	r := strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;")
	return r.Replace(v)
}

func truncate(v string, maxLen int) string {
	if len(v) <= maxLen {
		return v
	}
	if maxLen <= 3 {
		return v[:maxLen]
	}
	return v[:maxLen-3] + "..."
}

func formatOptionalPrice(v *float64) string {
	if v == nil {
		return "N/A"
	}
	rounded := int64(math.Round(*v))
	s := fmt.Sprintf("%d", rounded)
	var out []byte
	for i, c := range s {
		if i > 0 && (len(s)-i)%3 == 0 {
			out = append(out, ',')
		}
		out = append(out, byte(c))
	}
	return string(out) + " EGP"
}
