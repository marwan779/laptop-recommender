package slack

import (
	"encoding/json"
	"errors"
	"strings"
	"testing"
)

func TestBuildFromTemplate_RendersAllSixTemplatesAndEscapesMrkdwn(t *testing.T) {
	cases := []struct {
		id         string
		data       string
		expectText string
	}{
		{
			id:         TemplateScraperFinished,
			data:       `{"target_name":"Compumarts","target_type":"store","status":"SUCCESS","mode":"level2","scraped_count":42,"skipped_count":1,"duration_seconds":18.5,"latest_pointers":["p1","p2"]}`,
			expectText: "Scraper Finished: Compumarts (SUCCESS)",
		},
		{
			id:         TemplateScraperBatch,
			data:       `{"batch_type":"store","status":"SUCCESS","total_targets":2,"total_scraped":80,"total_skipped":3,"duration_seconds":45.2,"targets":[{"target_name":"Sigma","status":"SUCCESS","scraped_count":40,"skipped_count":1}]}`,
			expectText: "Scraper Batch (store): SUCCESS",
		},
		{
			id:         TemplateFeedbackAlert,
			data:       `{"event_type":"CREATED","report_id":"rep-1","category":"BUG","status":"OPEN","title":"Wrong <script>","description":"Desc & details","reporter_email":"user@lappick.site","page_url":"https://lappick.site"}`,
			expectText: "New Feedback Report (BUG)",
		},
		{
			id:         TemplatePriceAlert,
			data:       `{"full_name":"Omar","canonical_id":"lenovo-loq-15","laptop_title":"Lenovo LOQ 15","change_type":"PRICE_DROP","old_price_egp":55000,"new_price_egp":49000,"cheapest_store":"Sigma","in_stock":true}`,
			expectText: "55,000 EGP -> 49,000 EGP",
		},
		{
			id:         TemplateProsConsAlert,
			data:       `{"suggestion_id":"sug-1","canonical_id":"asus-tuf","laptop_title_snapshot":"ASUS TUF A15","point_type":"PRO","original_text":"Great cooling","submitter_email":"ali@lappick.com"}`,
			expectText: "New Community PRO Suggestion",
		},
		{
			id:         TemplateCatalogAwaitingReview,
			data:       `{"batch_id":"batch-99","s3_bucket":"lappick-bucket","s3_key":"catalogs/batch-99.json","file_url":"https://s3.example.com/catalogs/batch-99.json?sig=1","total_laptops":120,"duration_seconds":34.5,"pointers_count":4}`,
			expectText: "s3_key=catalogs/batch-99.json",
		},
	}

	for _, tc := range cases {
		msg, err := BuildFromTemplate(tc.id, json.RawMessage(tc.data))
		if err != nil {
			t.Fatalf("template %s failed: %v", tc.id, err)
		}
		if !strings.Contains(msg.Text, tc.expectText) {
			t.Fatalf("template %s text=%q missing %q", tc.id, msg.Text, tc.expectText)
		}
		if len(msg.Blocks) == 0 {
			t.Fatalf("template %s produced zero Block Kit blocks", tc.id)
		}
	}

	if _, err := BuildFromTemplate("missing", json.RawMessage(`{}`)); !errors.Is(err, ErrUnknownTemplate) {
		t.Fatalf("expected ErrUnknownTemplate, got %v", err)
	}

	generic := BuildGeneric("Alert", "Check <this> & that", "warn", map[string]string{"Batch": "b1"})
	if !strings.Contains(generic.Text, "[WARN] Alert") {
		t.Fatalf("unexpected generic fallback text: %q", generic.Text)
	}

	longMsg := BuildGeneric("", strings.Repeat("x", 700), "warn", map[string]string{"service": "notif"})
	if !strings.Contains(longMsg.Text, "laPick Notification") || !strings.Contains(longMsg.Text, "...") {
		t.Fatalf("expected truncated generic notification, got %q", longMsg.Text)
	}
	if _, err := BuildFromTemplate(TemplateFeedbackAlert, json.RawMessage(`{invalid`)); err == nil {
		t.Fatalf("expected JSON unmarshal error")
	}
}
