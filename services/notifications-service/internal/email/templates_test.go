package email

import (
	"encoding/json"
	"errors"
	"strings"
	"testing"
)

func TestTemplateRenderer_RendersAllSevenTemplatesAndEscapesXSS(t *testing.T) {
	r := NewTemplateRenderer("https://lappick.site")

	cases := []struct {
		id              string
		data            string
		expectInSubject string
		expectInHTML    string
		forbidInHTML    string
	}{
		{
			id:              TemplateEmailVerification,
			data:            `{"recipient_name":"<script>alert(1)</script>","preferred_language":"en","verification_url":"https://lappick.site/verify-email?token=abc","expires_in_minutes":30}`,
			expectInSubject: "Verify your email address",
			expectInHTML:    "&lt;script&gt;alert(1)&lt;/script&gt;",
			forbidInHTML:    "<script>alert(1)</script>",
		},
		{
			id:              TemplatePriceAlert,
			data:            `{"full_name":"Omar","preferred_language":"en","canonical_id":"lenovo-loq-15","laptop_title":"Lenovo LOQ 15","change_type":"PRICE_DROP","old_price_egp":55000,"new_price_egp":49000,"cheapest_store":"Sigma","in_stock":true}`,
			expectInSubject: "Price Drop: Lenovo LOQ 15",
			expectInHTML:    "SAVE 6,000 EGP",
		},
		{
			id:              TemplateFeedbackAdminAlert,
			data:            `{"admin_name":"Admin","report_id":"r1","category":"BUG","title":"Wrong GPU","description":"Listed 4050 instead of 4060","reporter_email":"user@lappick.com"}`,
			expectInSubject: "[New Report · BUG] Wrong GPU",
			expectInHTML:    "Wrong GPU",
		},
		{
			id:              TemplateFeedbackReviewed,
			data:            `{"recipient_name":"Sara","preferred_language":"ar","report_id":"r2","category":"PRICE","title":"سعر قديم","status":"RESOLVED","admin_notes":"تم التحديث"}`,
			expectInSubject: "تحديث بلاغك (RESOLVED)",
			expectInHTML:    "تم التحديث",
		},
		{
			id:              TemplateProsConsReviewed,
			data:            `{"recipient_name":"Ali","preferred_language":"en","suggestion_id":"s1","canonical_id":"asus-tuf","laptop_title_snapshot":"ASUS TUF A15","point_type":"PRO","original_text":"Great cooling","status":"APPROVED","approved_text_en":"Excellent dual-fan thermals"}`,
			expectInSubject: "Community Insight APPROVED: ASUS TUF A15",
			expectInHTML:    "Excellent dual-fan thermals",
		},
		{
			id:              TemplateScraperFinished,
			data:            `{"target_name":"Compumarts","target_type":"store","status":"SUCCESS","mode":"level2","scraped_count":42,"skipped_count":1,"duration_seconds":18.5,"timestamp":"2026-12-06T12:00:00Z","storage_key":"catalogs/compumarts.json","latest_pointers":["p1","p2"]}`,
			expectInSubject: "[SUCCESS] Compumarts Scrape Report",
			expectInHTML:    "catalogs/compumarts.json",
		},
		{
			id:              TemplateScraperBatch,
			data:            `{"batch_type":"store","status":"SUCCESS","total_targets":1,"total_scraped":42,"total_skipped":1,"duration_seconds":18.5,"finished_at":"2026-12-06T12:00:00Z","targets":[{"target_name":"Sigma","mode":"level2","scraped_count":42,"skipped_count":1,"status":"SUCCESS"}]}`,
			expectInSubject: "[SUCCESS] Retail Stores Scrape Complete",
			expectInHTML:    "Sigma",
		},
	}

	for _, tc := range cases {
		res, err := r.Render(tc.id, json.RawMessage(tc.data))
		if err != nil {
			t.Fatalf("template %s failed: %v", tc.id, err)
		}
		if !strings.Contains(res.Subject, tc.expectInSubject) {
			t.Fatalf("template %s subject=%q missing %q", tc.id, res.Subject, tc.expectInSubject)
		}
		if !strings.Contains(res.HTMLBody, tc.expectInHTML) {
			t.Fatalf("template %s HTML missing %q", tc.id, tc.expectInHTML)
		}
		if tc.forbidInHTML != "" && strings.Contains(res.HTMLBody, tc.forbidInHTML) {
			t.Fatalf("template %s HTML leaked unescaped %q", tc.id, tc.forbidInHTML)
		}
		if strings.TrimSpace(res.PlainTextBody) == "" {
			t.Fatalf("template %s produced empty plaintext body", tc.id)
		}
	}

	if _, err := r.Render("missing_template", json.RawMessage(`{}`)); !errors.Is(err, ErrUnknownTemplate) {
		t.Fatalf("expected ErrUnknownTemplate, got %v", err)
	}
}
