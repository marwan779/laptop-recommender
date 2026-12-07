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
		{
			id:              TemplateEmailVerification,
			data:            `{"recipient_name":"","preferred_language":"ar","verification_url":"https://lappick.site/verify-email?token=abc","expires_in_minutes":30}`,
			expectInSubject: "تأكيد بريدك الإلكتروني",
			expectInHTML:    "تأكيد البريد الإلكتروني",
		},
		{
			id:              TemplatePriceAlert,
			data:            `{"full_name":"","preferred_language":"ar","canonical_id":"lenovo-loq-15","laptop_title":"Lenovo LOQ 15","change_type":"BACK_IN_STOCK","old_price_egp":0,"new_price_egp":49000,"cheapest_store":"Sigma","in_stock":true}`,
			expectInSubject: "متوفر الآن",
			expectInHTML:    "Sigma",
		},
		{
			id:              TemplateProsConsReviewed,
			data:            `{"recipient_name":"Ali","preferred_language":"ar","suggestion_id":"s2","canonical_id":"asus-tuf","laptop_title_snapshot":"ASUS TUF A15","point_type":"CON","original_text":"Warm palmrest","status":"REJECTED","admin_notes":"Duplicate point"}`,
			expectInSubject: "تحديث مساهمتك (REJECTED)",
			expectInHTML:    "Duplicate point",
		},
		{
			id:              TemplateScraperFinished,
			data:            `{"target_name":"Compumarts","target_type":"store","status":"FAILED","mode":"level2","scraped_count":0,"skipped_count":5,"duration_seconds":10.5,"timestamp":"2026-12-06T12:00:00Z","error_message":"timeout","until_model":"LOQ 15"}`,
			expectInSubject: "[FAILED] Compumarts Scrape Failed",
			expectInHTML:    "timeout",
		},
		{
			id:              TemplatePriceAlert,
			data:            `{"full_name":"Nour","preferred_language":"en","canonical_id":"hp-victus","laptop_title":"HP Victus 16","change_type":"PRICE_INCREASE","old_price_egp":40000,"new_price_egp":43000,"cheapest_store":"CompuMarts","in_stock":false}`,
			expectInSubject: "Price Update",
			expectInHTML:    "Out of Stock",
		},
		{
			id:              TemplateFeedbackReviewed,
			data:            `{"recipient_name":"","preferred_language":"en","report_id":"r3","category":"BUG","title":"Typo","status":"DISMISSED","admin_notes":"Cannot reproduce"}`,
			expectInSubject: "Report Update (DISMISSED)",
			expectInHTML:    "Cannot reproduce",
		},
		{
			id:              TemplateFeedbackAdminAlert,
			data:            `{"admin_name":"","report_id":"r1","category":"BUG","title":"Wrong GPU","description":"Listed 4050","reporter_email":"","laptop_title_snapshot":"Victus","public_base_url":"https://lappick.site/"}`,
			expectInSubject: "[New Report · BUG] Wrong GPU",
			expectInHTML:    "Anonymous guest",
		},
		{
			id:              TemplateScraperBatch,
			data:            `{"batch_type":"official","status":"PARTIAL","total_targets":2,"total_scraped":10,"total_skipped":1,"duration_seconds":5.0,"finished_at":"2026-12-06T12:00:00Z","targets":[{"target_name":"Lenovo","mode":"level1","scraped_count":10,"skipped_count":1,"status":"FAILED"}]}`,
			expectInSubject: "[PARTIAL] Retail Stores Scrape Complete",
			expectInHTML:    "Lenovo",
		},
	}

	if rEmpty := NewTemplateRenderer(""); rEmpty.defaultBaseURL != "https://lappick.site" {
		t.Fatalf("expected defaultBaseURL fallback, got %q", rEmpty.defaultBaseURL)
	}
	if formatOptionalEGP(nil) != "—" {
		t.Fatalf("expected em-dash for nil price")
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
