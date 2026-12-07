package email

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"html/template"
	"math"
	"net/url"
	"strings"
)

// Template IDs supported across users-service and scraper-service.
const (
	TemplateEmailVerification  = "email_verification"
	TemplatePriceAlert         = "price_alert"
	TemplateFeedbackAdminAlert = "feedback_admin_alert"
	TemplateFeedbackReviewed   = "feedback_reviewed"
	TemplateProsConsReviewed   = "pros_cons_reviewed"
	TemplateScraperFinished    = "scraper_finished"
	TemplateScraperBatch       = "scraper_batch"
)

// ErrUnknownTemplate is returned when template_id does not match a registered template.
var ErrUnknownTemplate = errors.New("unknown email template")

// RenderedEmail holds the generated subject, HTML body, and plaintext fallback.
type RenderedEmail struct {
	Subject       string
	HTMLBody      string
	PlainTextBody string
}

// TemplateRenderer renders all laPick transactional and operational email templates.
type TemplateRenderer struct {
	defaultBaseURL string
}

// NewTemplateRenderer creates a TemplateRenderer with a fallback public base URL.
func NewTemplateRenderer(defaultBaseURL string) *TemplateRenderer {
	base := strings.TrimRight(strings.TrimSpace(defaultBaseURL), "/")
	if base == "" {
		base = "https://lappick.site"
	}
	return &TemplateRenderer{defaultBaseURL: base}
}

// Render builds subject, HTML, and plaintext bodies for templateID from raw JSON data.
func (r *TemplateRenderer) Render(templateID string, rawData json.RawMessage) (RenderedEmail, error) {
	id := strings.ToLower(strings.TrimSpace(templateID))
	switch id {
	case TemplateEmailVerification:
		return r.renderEmailVerification(rawData)
	case TemplatePriceAlert:
		return r.renderPriceAlert(rawData)
	case TemplateFeedbackAdminAlert:
		return r.renderFeedbackAdminAlert(rawData)
	case TemplateFeedbackReviewed:
		return r.renderFeedbackReviewed(rawData)
	case TemplateProsConsReviewed:
		return r.renderProsConsReviewed(rawData)
	case TemplateScraperFinished:
		return r.renderScraperFinished(rawData)
	case TemplateScraperBatch:
		return r.renderScraperBatch(rawData)
	default:
		return RenderedEmail{}, fmt.Errorf("%w: %s", ErrUnknownTemplate, templateID)
	}
}

// --- 1. Email Verification ---

type EmailVerificationData struct {
	RecipientName     string `json:"recipient_name"`
	PreferredLanguage string `json:"preferred_language"`
	VerificationURL   string `json:"verification_url"`
	ExpiresInMinutes  int    `json:"expires_in_minutes"`
}

var emailVerificationTmpl = template.Must(template.New("email_verification").Parse(`<!DOCTYPE html>
<html lang="{{.Lang}}" dir="{{.Dir}}">
<head><meta charset="utf-8" /><title>{{.Subject}}</title></head>
<body style="margin:0;padding:0;background-color:#080B10;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#E6EDF3;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#080B10;padding:32px 14px;">
    <tr><td align="center">
      <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;width:100%;background-color:#10161F;border:1px solid #222E3F;border-radius:16px;overflow:hidden;">
        <tr><td height="4" style="background-color:#E9B949;font-size:0;line-height:0;">&nbsp;</td></tr>
        <tr><td style="padding:20px 26px;background-color:#141C27;border-bottom:1px solid #1E2836;text-align:{{.Align}};">
          <span style="font-size:11px;font-weight:800;letter-spacing:1.2px;color:#22D3EE;text-transform:uppercase;"><span style="text-transform:none;">la<span style="color:#E9B949;">P</span>ick</span> · ACCOUNT SECURITY</span>
        </td></tr>
        <tr><td style="padding:26px;text-align:{{.Align}};">
          <div style="font-size:14px;color:#9FB0C3;margin-bottom:6px;">{{.Greeting}}</div>
          <h1 style="margin:0 0 14px 0;font-size:21px;color:#F8FAFC;">{{.Headline}}</h1>
          <p style="margin:0 0 22px 0;font-size:14px;line-height:1.65;color:#CBD5E1;">{{.Body}}</p>
          <div style="text-align:center;margin:24px 0;">
            <a href="{{.VerificationURL}}" target="_blank" style="display:inline-block;background-color:#E9B949;color:#0A0E13;font-size:14px;font-weight:800;text-decoration:none;padding:13px 28px;border-radius:10px;">{{.CTA}}</a>
          </div>
          <p style="margin:18px 0 0 0;font-size:12px;line-height:1.5;color:#7D8FA3;">{{.Footer}}</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`))

func (r *TemplateRenderer) renderEmailVerification(raw json.RawMessage) (RenderedEmail, error) {
	var d EmailVerificationData
	if err := json.Unmarshal(raw, &d); err != nil {
		return RenderedEmail{}, err
	}
	if strings.TrimSpace(d.VerificationURL) == "" {
		return RenderedEmail{}, errors.New("verification_url is required")
	}
	if d.ExpiresInMinutes <= 0 {
		d.ExpiresInMinutes = 30
	}

	ar := isArabic(d.PreferredLanguage)
	name := strings.TrimSpace(d.RecipientName)
	if name == "" {
		if ar {
			name = "أهلاً بك"
		} else {
			name = "there"
		}
	}

	subject := "Verify your email address - laPick"
	greeting := fmt.Sprintf("Hi %s,", name)
	headline := "Confirm your email address"
	body := fmt.Sprintf("Thanks for signing up for laPick. Click the button below to verify your email address and activate your account. This link expires in %d minutes.", d.ExpiresInMinutes)
	cta := "Verify Email Address"
	footer := "If you did not create this account, you can safely ignore this email."
	plain := fmt.Sprintf("Hi %s,\n\nPlease verify your email address to activate your laPick account:\n%s\n\nThis link expires in %d minutes. If you did not create this account, you can safely ignore this email.", name, d.VerificationURL, d.ExpiresInMinutes)

	if ar {
		subject = "تأكيد بريدك الإلكتروني - laPick"
		greeting = fmt.Sprintf("مرحباً %s،", name)
		headline = "تأكيد بريدك الإلكتروني"
		body = fmt.Sprintf("شكراً لتسجيلك في laPick. اضغط على الزر أدناه لتأكيد بريدك الإلكتروني وتفعيل حسابك. ينتهي هذا الرابط خلال %d دقيقة.", d.ExpiresInMinutes)
		cta = "تأكيد البريد الإلكتروني"
		footer = "إذا لم تقم بإنشاء هذا الحساب، يمكنك تجاهل هذه الرسالة بأمان."
		plain = fmt.Sprintf("مرحباً %s،\n\nيرجى تأكيد بريدك الإلكتروني لتفعيل حسابك في laPick:\n%s\n\nينتهي هذا الرابط خلال %d دقيقة. إذا لم تقم بإنشاء هذا الحساب، يمكنك تجاهل هذه الرسالة.", name, d.VerificationURL, d.ExpiresInMinutes)
	}

	html, err := execHTML(emailVerificationTmpl, map[string]any{
		"Lang":            langCode(ar),
		"Dir":             dirCode(ar),
		"Align":           alignCode(ar),
		"Subject":         subject,
		"Greeting":        greeting,
		"Headline":        headline,
		"Body":            body,
		"VerificationURL": d.VerificationURL,
		"CTA":             cta,
		"Footer":          footer,
	})
	if err != nil {
		return RenderedEmail{}, err
	}
	return RenderedEmail{Subject: subject, HTMLBody: html, PlainTextBody: plain}, nil
}

// --- 2. Price Alert ---

type PriceAlertData struct {
	FullName          string   `json:"full_name"`
	PreferredLanguage string   `json:"preferred_language"`
	CanonicalID       string   `json:"canonical_id"`
	LaptopTitle       string   `json:"laptop_title"`
	ChangeType        string   `json:"change_type"`
	OldPriceEgp       *float64 `json:"old_price_egp"`
	NewPriceEgp       *float64 `json:"new_price_egp"`
	CheapestStore     string   `json:"cheapest_store"`
	InStock           bool     `json:"in_stock"`
	PublicBaseURL     string   `json:"public_base_url"`
}

var priceAlertTmpl = template.Must(template.New("price_alert").Parse(`<!DOCTYPE html>
<html lang="{{.Lang}}" dir="{{.Dir}}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>{{.Subject}}</title>
</head>
<body style="margin:0;padding:0;background-color:#080B10;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#E6EDF3;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#080B10;padding:36px 14px;">
    <tr><td align="center">
      <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;width:100%;background-color:#10161F;border:1px solid #222E3F;border-radius:16px;overflow:hidden;">
        <tr><td height="4" style="background-color:#E9B949;font-size:0;line-height:0;">&nbsp;</td></tr>
        <tr><td style="padding:22px 28px;background-color:#141C27;border-bottom:1px solid #1E2836;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
            <tr>
              <td style="text-align:{{.Align}};"><div style="font-size:11px;font-weight:800;letter-spacing:1.4px;color:#22D3EE;">la<span style="color:#E9B949;">P</span>ick</div></td>
              <td align="{{.OppAlign}}"><span style="display:inline-block;background-color:{{.BadgeBg}};border:1px solid {{.BadgeBorder}};border-radius:6px;padding:4px 10px;font-size:10px;font-weight:800;letter-spacing:0.9px;color:{{.BadgeColor}};">{{.BadgeText}}</span></td>
            </tr>
          </table>
        </td></tr>
        <tr><td style="padding:28px 28px 18px 28px;text-align:{{.Align}};">
          <div style="font-size:14px;color:#9FB0C3;margin-bottom:6px;">{{.Greeting}}</div>
          <h1 style="margin:0;font-size:21px;line-height:1.35;font-weight:700;color:#F8FAFC;">{{.Headline}}</h1>
        </td></tr>
        <tr><td style="padding:0 28px 24px 28px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#161F2B;border:1px solid #2A384C;border-radius:12px;">
            <tr><td style="padding:22px;text-align:{{.Align}};">
              <div style="font-size:18px;font-weight:700;line-height:1.4;color:#FFFFFF;">{{.LaptopTitle}}</div>
              <div style="margin-top:4px;font-family:'Courier New',Courier,monospace;font-size:11px;color:#6E8299;">{{.CanonicalID}}</div>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin-top:18px;border-top:1px solid #233042;border-bottom:1px solid #233042;">
                <tr>
                  <td width="55%" valign="top" style="padding:14px 0;text-align:{{.Align}};">
                    <div style="font-size:10px;font-weight:700;letter-spacing:0.9px;color:#7D8FA3;text-transform:uppercase;">{{.NewPriceLabel}}</div>
                    <div style="margin-top:4px;font-size:28px;font-weight:800;line-height:1.15;color:#E9B949;">{{.NewPriceText}}</div>
                  </td>
                  {{if .ShowOldPrice}}
                  <td width="45%" valign="top" style="padding:12px 0;text-align:{{.Align}};">
                    <div style="font-size:10px;font-weight:700;letter-spacing:0.9px;color:#7D8FA3;text-transform:uppercase;">{{.OldPriceLabel}}</div>
                    <div style="margin-top:6px;font-size:17px;font-weight:600;color:#7D8FA3;text-decoration:line-through;">{{.OldPriceText}}</div>
                  </td>
                  {{end}}
                </tr>
                {{if .SaveText}}
                <tr><td style="padding-top:10px;padding-bottom:12px;text-align:{{.Align}};">
                  <span style="display:inline-block;background-color:#0D2B24;border:1px solid #1F5E4B;border-radius:999px;padding:5px 12px;font-size:12px;font-weight:700;color:#34D399;">{{.SaveText}}</span>
                </td></tr>
                {{end}}
              </table>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin-top:14px;">
                <tr>
                  <td width="55%" valign="top" style="padding-top:4px;text-align:{{.Align}};">
                    <div style="font-size:10px;font-weight:700;letter-spacing:0.9px;color:#7D8FA3;text-transform:uppercase;">{{.StoreLabel}}</div>
                    <div style="margin-top:5px;font-size:14px;font-weight:600;color:#F1F5F9;">{{.Store}}</div>
                  </td>
                  <td width="45%" valign="top" style="padding-top:4px;text-align:{{.Align}};">
                    <div style="font-size:10px;font-weight:700;letter-spacing:0.9px;color:#7D8FA3;text-transform:uppercase;">{{.StockLabel}}</div>
                    <div style="margin-top:5px;font-size:14px;font-weight:700;color:{{.StockColor}};">&#9679; {{.StockValue}}</div>
                  </td>
                </tr>
              </table>
              <div style="text-align:center;margin-top:20px;">
                <a href="{{.CTAURL}}" target="_blank" style="display:inline-block;background-color:#E9B949;color:#0A0E13;font-size:13.5px;font-weight:800;text-decoration:none;padding:11px 24px;border-radius:10px;">{{.CTALabel}}</a>
              </div>
            </td></tr>
          </table>
        </td></tr>
        <tr><td style="padding:18px 28px;background-color:#0C1118;border-top:1px solid #1E2836;text-align:{{.Align}};">
          <div style="font-size:11.5px;line-height:1.6;color:#6E8299;">{{.Footer}}</div>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`))

func (r *TemplateRenderer) renderPriceAlert(raw json.RawMessage) (RenderedEmail, error) {
	var d PriceAlertData
	if err := json.Unmarshal(raw, &d); err != nil {
		return RenderedEmail{}, err
	}
	ar := isArabic(d.PreferredLanguage)
	title := strings.TrimSpace(d.LaptopTitle)
	if title == "" {
		title = d.CanonicalID
	}
	changeType := strings.ToUpper(strings.TrimSpace(d.ChangeType))
	if changeType == "" {
		changeType = "PRICE_CHANGE"
	}

	var subject, badgeText, badgeColor, badgeBg, badgeBorder, headline string
	switch changeType {
	case "PRICE_DROP":
		badgeColor, badgeBg, badgeBorder = "#34D399", "#0D2B24", "#1F5E4B"
		if ar {
			subject = "انخفاض سعر: " + title
			badgeText = "انخفاض السعر"
			headline = "انخفض سعر لابتوب تتابعه في المفضلة"
		} else {
			subject = "Price Drop: " + title
			badgeText = "PRICE DROP"
			headline = "A laptop on your watchlist dropped in price"
		}
	case "RESTOCK", "BACK_IN_STOCK":
		badgeColor, badgeBg, badgeBorder = "#22D3EE", "#0C2730", "#1C596B"
		if ar {
			subject = "متوفر الآن: " + title
			badgeText = "متوفر مجدداً"
			headline = "عاد اللابتوب للتوفر في المتاجر"
		} else {
			subject = "Back in Stock: " + title
			badgeText = "BACK IN STOCK"
			headline = "Your watched laptop is back in stock"
		}
	case "OUT_OF_STOCK":
		badgeColor, badgeBg, badgeBorder = "#F87171", "#2D1519", "#692831"
		if ar {
			subject = "نفد المخزون: " + title
			badgeText = "نفد المخزون"
			headline = "تغيرت حالة توفر اللابتوب"
		} else {
			subject = "Out of Stock: " + title
			badgeText = "OUT OF STOCK"
			headline = "Stock status changed on your watchlist"
		}
	default:
		badgeColor, badgeBg, badgeBorder = "#F5C95C", "#2A2110", "#664E1D"
		if ar {
			subject = "تحديث سعر: " + title
			badgeText = "تحديث السعر"
			headline = "تحديث جديد لسعر اللابتوب"
		} else {
			subject = "Price Update: " + title
			badgeText = "PRICE UPDATE"
			headline = "New price update for your watched laptop"
		}
	}

	name := strings.TrimSpace(d.FullName)
	if name == "" {
		name = "there"
	}
	store := strings.TrimSpace(d.CheapestStore)
	if store == "" {
		store = "Egyptian Storefront"
	}

	oldText := formatOptionalEGP(d.OldPriceEgp)
	newText := formatOptionalEGP(d.NewPriceEgp)
	showOld := d.OldPriceEgp != nil && (d.NewPriceEgp == nil || *d.OldPriceEgp != *d.NewPriceEgp)
	saveText := ""
	if d.OldPriceEgp != nil && d.NewPriceEgp != nil && *d.OldPriceEgp > *d.NewPriceEgp {
		diff := *d.OldPriceEgp - *d.NewPriceEgp
		pct := 0.0
		if *d.OldPriceEgp > 0 {
			pct = math.Round((diff/(*d.OldPriceEgp))*1000) / 10
		}
		if ar {
			saveText = fmt.Sprintf("وفر %s (%.1f%%-)", formatEGP(diff), pct)
		} else {
			saveText = fmt.Sprintf("SAVE %s (-%.1f%%)", formatEGP(diff), pct)
		}
	}

	baseURL := strings.TrimRight(strings.TrimSpace(d.PublicBaseURL), "/")
	if baseURL == "" {
		baseURL = r.defaultBaseURL
	}
	ctaURL := fmt.Sprintf("%s/?laptop=%s", baseURL, url.QueryEscape(d.CanonicalID))

	stockValue, stockColor := "Out of Stock", "#F87171"
	if ar {
		stockValue = "غير متوفر"
	}
	if d.InStock {
		stockColor = "#34D399"
		if ar {
			stockValue = "متوفر للشراء"
		} else {
			stockValue = "In Stock"
		}
	}

	html, err := execHTML(priceAlertTmpl, map[string]any{
		"Lang":          langCode(ar),
		"Dir":           dirCode(ar),
		"Align":         alignCode(ar),
		"OppAlign":      oppAlignCode(ar),
		"Subject":       subject,
		"BadgeText":     badgeText,
		"BadgeColor":    badgeColor,
		"BadgeBg":       badgeBg,
		"BadgeBorder":   badgeBorder,
		"Greeting":      greetingText(ar, name),
		"Headline":      headline,
		"LaptopTitle":   title,
		"CanonicalID":   d.CanonicalID,
		"NewPriceLabel": ternary(ar, "أفضل سعر الآن", "CURRENT BEST PRICE"),
		"NewPriceText":  newText,
		"OldPriceLabel": ternary(ar, "السعر السابق", "PREVIOUS"),
		"OldPriceText":  oldText,
		"ShowOldPrice":  showOld,
		"SaveText":      saveText,
		"StoreLabel":    ternary(ar, "أرخص متجر", "CHEAPEST STORE"),
		"Store":         store,
		"StockLabel":    ternary(ar, "حالة التوفر", "AVAILABILITY"),
		"StockValue":    stockValue,
		"StockColor":    stockColor,
		"CTAURL":        ctaURL,
		"CTALabel":      ternary(ar, "عرض اللابتوب ومقارنة المتاجر", "View Laptop & Store Offers"),
		"Footer": ternary(ar,
			"تصلك هذه الرسالة لأنك فعّلت تنبيهات الأسعار لهذا الجهاز في laPick.",
			"You received this alert because price & stock notifications are enabled in your laPick watchlist."),
	})
	if err != nil {
		return RenderedEmail{}, err
	}

	plain := fmt.Sprintf("Hi %s,\n\n%s (%s)\nPrevious Price: %s\nCurrent Price:  %s\nStore:          %s\nIn Stock:       %v\n",
		name, title, changeType, oldText, newText, store, d.InStock)
	return RenderedEmail{Subject: subject, HTMLBody: html, PlainTextBody: plain}, nil
}

// --- 3. Feedback Admin Alert ---

type FeedbackAdminAlertData struct {
	AdminName           string `json:"admin_name"`
	ReportID            string `json:"report_id"`
	Category            string `json:"category"`
	Title               string `json:"title"`
	Description         string `json:"description"`
	ReporterEmail       string `json:"reporter_email"`
	LaptopTitleSnapshot string `json:"laptop_title_snapshot"`
	PublicBaseURL       string `json:"public_base_url"`
}

var feedbackAdminTmpl = template.Must(template.New("feedback_admin_alert").Parse(`<!DOCTYPE html>
<html lang="en" dir="ltr">
<head><meta charset="utf-8" /><title>{{.Subject}}</title></head>
<body style="margin:0;padding:0;background-color:#080B10;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#E6EDF3;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#080B10;padding:32px 14px;">
    <tr><td align="center">
      <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;width:100%;background-color:#10161F;border:1px solid #222E3F;border-radius:16px;overflow:hidden;">
        <tr><td height="4" style="background-color:#22D3EE;font-size:0;line-height:0;">&nbsp;</td></tr>
        <tr><td style="padding:20px 26px;background-color:#141C27;border-bottom:1px solid #1E2836;">
          <div style="font-size:11px;font-weight:800;letter-spacing:1.3px;color:#22D3EE;text-transform:uppercase;"><span style="text-transform:none;">la<span style="color:#E9B949;">P</span>ick</span> ADMIN ALERT · NEW FEEDBACK REPORT</div>
        </td></tr>
        <tr><td style="padding:24px 26px;">
          <div style="font-size:14px;color:#9FB0C3;margin-bottom:8px;">Hi {{.AdminName}},</div>
          <h1 style="margin:0 0 16px 0;font-size:19px;color:#F8FAFC;">A new issue report was submitted</h1>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#161F2B;border:1px solid #2A384C;border-radius:12px;">
            <tr><td style="padding:20px;">
              <span style="display:inline-block;background-color:#2A2110;border:1px solid #664E1D;border-radius:6px;padding:3px 9px;font-size:11px;font-weight:700;color:#F5C95C;">{{.Category}}</span>
              <div style="margin-top:10px;font-size:17px;font-weight:700;color:#FFFFFF;">{{.Title}}</div>
              {{if .LaptopTitle}}<div style="margin-top:8px;font-size:12px;color:#22D3EE;font-weight:600;">Laptop: {{.LaptopTitle}}</div>{{end}}
              <div style="margin-top:12px;font-size:13.5px;line-height:1.6;color:#CBD5E1;">{{.Description}}</div>
              <div style="margin-top:14px;padding-top:12px;border-top:1px solid #233042;font-size:12px;color:#7D8FA3;">
                Reporter: <strong style="color:#E6EDF3;">{{.Reporter}}</strong>
              </div>
            </td></tr>
          </table>
        </td></tr>
        <tr><td align="center" style="padding:0 26px 26px 26px;">
          <a href="{{.AdminURL}}" target="_blank" style="display:inline-block;background-color:#E9B949;color:#0A0E13;font-size:13.5px;font-weight:800;text-decoration:none;padding:12px 24px;border-radius:10px;">Open Admin Console</a>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`))

func (r *TemplateRenderer) renderFeedbackAdminAlert(raw json.RawMessage) (RenderedEmail, error) {
	var d FeedbackAdminAlertData
	if err := json.Unmarshal(raw, &d); err != nil {
		return RenderedEmail{}, err
	}
	admin := strings.TrimSpace(d.AdminName)
	if admin == "" {
		admin = "Admin"
	}
	reporter := strings.TrimSpace(d.ReporterEmail)
	if reporter == "" {
		reporter = "Anonymous guest"
	}
	baseURL := strings.TrimRight(strings.TrimSpace(d.PublicBaseURL), "/")
	if baseURL == "" {
		baseURL = r.defaultBaseURL
	}
	subject := fmt.Sprintf("[New Report · %s] %s", d.Category, d.Title)
	html, err := execHTML(feedbackAdminTmpl, map[string]any{
		"Subject":     subject,
		"AdminName":   admin,
		"Category":    d.Category,
		"Title":       d.Title,
		"LaptopTitle": strings.TrimSpace(d.LaptopTitleSnapshot),
		"Description": d.Description,
		"Reporter":    reporter,
		"AdminURL":    baseURL + "/",
	})
	if err != nil {
		return RenderedEmail{}, err
	}
	plain := fmt.Sprintf("New Feedback Report (%s)\nTitle: %s\nReporter: %s\n\n%s\n", d.Category, d.Title, reporter, d.Description)
	return RenderedEmail{Subject: subject, HTMLBody: html, PlainTextBody: plain}, nil
}

// --- 4. Feedback Reviewed ---

type FeedbackReviewedData struct {
	RecipientName       string `json:"recipient_name"`
	PreferredLanguage   string `json:"preferred_language"`
	ReportID            string `json:"report_id"`
	Category            string `json:"category"`
	Title               string `json:"title"`
	Status              string `json:"status"`
	AdminNotes          string `json:"admin_notes"`
	LaptopTitleSnapshot string `json:"laptop_title_snapshot"`
}

var feedbackReviewedTmpl = template.Must(template.New("feedback_reviewed").Parse(`<!DOCTYPE html>
<html lang="{{.Lang}}" dir="{{.Dir}}">
<head><meta charset="utf-8" /><title>{{.Subject}}</title></head>
<body style="margin:0;padding:0;background-color:#080B10;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#E6EDF3;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#080B10;padding:32px 14px;">
    <tr><td align="center">
      <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;width:100%;background-color:#10161F;border:1px solid #222E3F;border-radius:16px;overflow:hidden;">
        <tr><td height="4" style="background-color:#E9B949;font-size:0;line-height:0;">&nbsp;</td></tr>
        <tr><td style="padding:20px 26px;background-color:#141C27;border-bottom:1px solid #1E2836;text-align:{{.Align}};">
          <span style="font-size:11px;font-weight:800;letter-spacing:1.2px;color:#22D3EE;">la<span style="color:#E9B949;">P</span>ick</span>
        </td></tr>
        <tr><td style="padding:24px 26px;text-align:{{.Align}};">
          <div style="font-size:14px;color:#9FB0C3;margin-bottom:6px;">{{.Greeting}}</div>
          <h1 style="margin:0 0 16px 0;font-size:20px;color:#F8FAFC;">{{.Headline}}</h1>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#161F2B;border:1px solid #2A384C;border-radius:12px;">
            <tr><td style="padding:20px;text-align:{{.Align}};">
              <span style="display:inline-block;background-color:{{.BadgeBg}};border:1px solid {{.BadgeBorder}};border-radius:6px;padding:4px 10px;font-size:11px;font-weight:800;color:{{.BadgeColor}};">{{.Status}}</span>
              <div style="margin-top:10px;font-size:16px;font-weight:700;color:#FFFFFF;">{{.Title}}</div>
              {{if .AdminNotes}}
              <div style="margin-top:12px;padding:12px;background-color:#10161F;border-radius:8px;border:1px solid #233042;font-size:13px;color:#CBD5E1;">{{.AdminNotes}}</div>
              {{end}}
            </td></tr>
          </table>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`))

func (r *TemplateRenderer) renderFeedbackReviewed(raw json.RawMessage) (RenderedEmail, error) {
	var d FeedbackReviewedData
	if err := json.Unmarshal(raw, &d); err != nil {
		return RenderedEmail{}, err
	}
	ar := isArabic(d.PreferredLanguage)
	name := strings.TrimSpace(d.RecipientName)
	if name == "" {
		name = "there"
	}
	bc, bb, bdr := statusColors(d.Status)
	subject := fmt.Sprintf("Report Update (%s): %s", d.Status, d.Title)
	headline := "Your feedback report has been reviewed"
	if ar {
		subject = fmt.Sprintf("تحديث بلاغك (%s): %s", d.Status, d.Title)
		headline = "تمت مراجعة بلاغك"
	}

	html, err := execHTML(feedbackReviewedTmpl, map[string]any{
		"Lang":        langCode(ar),
		"Dir":         dirCode(ar),
		"Align":       alignCode(ar),
		"Subject":     subject,
		"Greeting":    greetingText(ar, name),
		"Headline":    headline,
		"BadgeColor":  bc,
		"BadgeBg":     bb,
		"BadgeBorder": bdr,
		"Status":      d.Status,
		"Title":       d.Title,
		"AdminNotes":  strings.TrimSpace(d.AdminNotes),
	})
	if err != nil {
		return RenderedEmail{}, err
	}
	plain := fmt.Sprintf("%s\nStatus: %s\nTitle: %s\nNotes: %s\n", headline, d.Status, d.Title, d.AdminNotes)
	return RenderedEmail{Subject: subject, HTMLBody: html, PlainTextBody: plain}, nil
}

// --- 5. Pros/Cons Reviewed ---

type ProsConsReviewedData struct {
	RecipientName       string `json:"recipient_name"`
	PreferredLanguage   string `json:"preferred_language"`
	SuggestionID        string `json:"suggestion_id"`
	CanonicalID         string `json:"canonical_id"`
	LaptopTitleSnapshot string `json:"laptop_title_snapshot"`
	PointType           string `json:"point_type"`
	OriginalText        string `json:"original_text"`
	Status              string `json:"status"`
	ApprovedTextEn      string `json:"approved_text_en"`
	ApprovedTextAr      string `json:"approved_text_ar"`
	AdminNotes          string `json:"admin_notes"`
}

var prosConsReviewedTmpl = template.Must(template.New("pros_cons_reviewed").Parse(`<!DOCTYPE html>
<html lang="{{.Lang}}" dir="{{.Dir}}">
<head><meta charset="utf-8" /><title>{{.Subject}}</title></head>
<body style="margin:0;padding:0;background-color:#080B10;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#E6EDF3;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#080B10;padding:32px 14px;">
    <tr><td align="center">
      <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;width:100%;background-color:#10161F;border:1px solid #222E3F;border-radius:16px;overflow:hidden;">
        <tr><td height="4" style="background-color:#E9B949;font-size:0;line-height:0;">&nbsp;</td></tr>
        <tr><td style="padding:20px 26px;background-color:#141C27;border-bottom:1px solid #1E2836;text-align:{{.Align}};">
          <span style="font-size:11px;font-weight:800;letter-spacing:1.2px;color:#22D3EE;">la<span style="color:#E9B949;">P</span>ick</span>
        </td></tr>
        <tr><td style="padding:24px 26px;text-align:{{.Align}};">
          <div style="font-size:14px;color:#9FB0C3;margin-bottom:6px;">{{.Greeting}}</div>
          <h1 style="margin:0 0 16px 0;font-size:20px;color:#F8FAFC;">{{.Headline}}</h1>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#161F2B;border:1px solid #2A384C;border-radius:12px;">
            <tr><td style="padding:20px;text-align:{{.Align}};">
              <span style="display:inline-block;background-color:{{.BadgeBg}};border:1px solid {{.BadgeBorder}};border-radius:6px;padding:4px 10px;font-size:11px;font-weight:800;color:{{.BadgeColor}};">{{.Status}}</span>
              <div style="margin-top:10px;font-size:16px;font-weight:700;color:#FFFFFF;">{{.Laptop}} ({{.PointType}})</div>
              <div style="margin-top:8px;font-size:13px;color:#9FB0C3;">{{.OriginalText}}</div>
              {{if .PublishedText}}
              <div style="margin-top:12px;padding:12px;background-color:#0D2B24;border:1px solid #1F5E4B;border-radius:8px;font-size:13px;color:#34D399;">{{.PublishedText}}</div>
              {{end}}
              {{if .AdminNotes}}
              <div style="margin-top:12px;padding:12px;background-color:#10161F;border:1px solid #233042;border-radius:8px;font-size:13px;color:#CBD5E1;">{{.AdminNotes}}</div>
              {{end}}
            </td></tr>
          </table>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`))

func (r *TemplateRenderer) renderProsConsReviewed(raw json.RawMessage) (RenderedEmail, error) {
	var d ProsConsReviewedData
	if err := json.Unmarshal(raw, &d); err != nil {
		return RenderedEmail{}, err
	}
	ar := isArabic(d.PreferredLanguage)
	name := strings.TrimSpace(d.RecipientName)
	if name == "" {
		name = "there"
	}
	laptop := strings.TrimSpace(d.LaptopTitleSnapshot)
	if laptop == "" {
		laptop = d.CanonicalID
	}
	bc, bb, bdr := statusColors(d.Status)

	subject := fmt.Sprintf("Community Insight %s: %s", d.Status, laptop)
	headline := "Your laptop insight was reviewed"
	if ar {
		subject = fmt.Sprintf("تحديث مساهمتك (%s): %s", d.Status, laptop)
		headline = "تمت مراجعة مساهمتك حول اللابتوب"
	}

	published := strings.TrimSpace(d.ApprovedTextEn)
	if ar && strings.TrimSpace(d.ApprovedTextAr) != "" {
		published = strings.TrimSpace(d.ApprovedTextAr)
	}
	if !strings.EqualFold(d.Status, "APPROVED") {
		published = ""
	}

	html, err := execHTML(prosConsReviewedTmpl, map[string]any{
		"Lang":          langCode(ar),
		"Dir":           dirCode(ar),
		"Align":         alignCode(ar),
		"Subject":       subject,
		"Greeting":      greetingText(ar, name),
		"Headline":      headline,
		"BadgeColor":    bc,
		"BadgeBg":       bb,
		"BadgeBorder":   bdr,
		"Status":        d.Status,
		"Laptop":        laptop,
		"PointType":     d.PointType,
		"OriginalText":  d.OriginalText,
		"PublishedText": published,
		"AdminNotes":    strings.TrimSpace(d.AdminNotes),
	})
	if err != nil {
		return RenderedEmail{}, err
	}
	plain := fmt.Sprintf("%s\nLaptop: %s (%s)\nStatus: %s\nOriginal: %s\n", headline, laptop, d.PointType, d.Status, d.OriginalText)
	return RenderedEmail{Subject: subject, HTMLBody: html, PlainTextBody: plain}, nil
}

// --- 6. Scraper Finished (Single Target) ---

type ScraperFinishedData struct {
	TargetName      string   `json:"target_name"`
	TargetType      string   `json:"target_type"`
	Status          string   `json:"status"`
	Mode            string   `json:"mode"`
	ScrapedCount    int      `json:"scraped_count"`
	SkippedCount    int      `json:"skipped_count"`
	DurationSeconds float64  `json:"duration_seconds"`
	Timestamp       string   `json:"timestamp"`
	LatestPointers  []string `json:"latest_pointers"`
	UntilModel      string   `json:"until_model"`
	StorageKey      string   `json:"storage_key"`
	ErrorMessage    string   `json:"error_message"`
}

var scraperFinishedTmpl = template.Must(template.New("scraper_finished").Parse(`<!DOCTYPE html>
<html lang="en" dir="ltr">
<head><meta charset="utf-8" /><title>{{.Subject}}</title></head>
<body style="margin:0;padding:0;background-color:#080B10;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#E6EDF3;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#080B10;padding:32px 14px;">
    <tr><td align="center">
      <table role="presentation" width="620" cellspacing="0" cellpadding="0" border="0" style="max-width:620px;width:100%;background-color:#10161F;border:1px solid #222E3F;border-radius:16px;overflow:hidden;">
        <tr><td height="4" style="background-color:#22D3EE;font-size:0;line-height:0;">&nbsp;</td></tr>
        <tr><td style="padding:20px 26px;background-color:#141C27;border-bottom:1px solid #1E2836;">
          <div style="font-size:11px;font-weight:800;letter-spacing:1.2px;color:#22D3EE;text-transform:uppercase;"><span style="text-transform:none;">la<span style="color:#E9B949;">P</span>ick</span> SCRAPER · {{.Category}}</div>
          <h1 style="margin:6px 0 0 0;font-size:20px;color:#F8FAFC;">{{.TargetName}} Scraping Summary</h1>
          <div style="margin-top:4px;font-size:12px;color:#7D8FA3;">Finished at {{.Timestamp}} · Took {{.Duration}}s · Status: <strong style="color:#E9B949;">{{.Status}}</strong></div>
        </td></tr>
        <tr><td style="padding:22px 26px;">
          {{if .ErrorMessage}}
          <div style="margin-bottom:16px;padding:12px 14px;background-color:#2D1519;border:1px solid #692831;border-radius:8px;font-size:13px;color:#F87171;">
            <strong>Execution Error:</strong> {{.ErrorMessage}}
          </div>
          {{end}}
          <table role="presentation" width="100%" cellspacing="8" cellpadding="0" border="0">
            <tr>
              <td width="25%" style="background:#161F2B;border:1px solid #2A384C;border-radius:8px;padding:12px;text-align:center;">
                <div style="font-size:10px;color:#7D8FA3;text-transform:uppercase;">Scraped</div>
                <div style="margin-top:4px;font-size:20px;font-weight:800;color:#34D399;">{{.ScrapedCount}}</div>
              </td>
              <td width="25%" style="background:#161F2B;border:1px solid #2A384C;border-radius:8px;padding:12px;text-align:center;">
                <div style="font-size:10px;color:#7D8FA3;text-transform:uppercase;">Skipped</div>
                <div style="margin-top:4px;font-size:20px;font-weight:800;color:#F87171;">{{.SkippedCount}}</div>
              </td>
              <td width="25%" style="background:#161F2B;border:1px solid #2A384C;border-radius:8px;padding:12px;text-align:center;">
                <div style="font-size:10px;color:#7D8FA3;text-transform:uppercase;">Mode</div>
                <div style="margin-top:4px;font-size:14px;font-weight:700;color:#F8FAFC;">{{.Mode}}</div>
              </td>
              <td width="25%" style="background:#161F2B;border:1px solid #2A384C;border-radius:8px;padding:12px;text-align:center;">
                <div style="font-size:10px;color:#7D8FA3;text-transform:uppercase;">Duration</div>
                <div style="margin-top:4px;font-size:18px;font-weight:800;color:#22D3EE;">{{.Duration}}s</div>
              </td>
            </tr>
          </table>
          {{if .StorageKey}}
          <div style="margin-top:14px;padding:10px 14px;background-color:#0D2B24;border:1px solid #1F5E4B;border-radius:8px;font-size:12px;color:#34D399;">
            <strong>S3 Object Key:</strong> <code>{{.StorageKey}}</code>
          </div>
          {{end}}
          {{if .UntilModel}}
          <div style="margin-top:10px;font-size:12px;color:#9FB0C3;">
            <strong>Incremental Watermark:</strong> <code>{{.UntilModel}}</code>
          </div>
          {{end}}
          {{if .Pointers}}
          <div style="margin-top:14px;padding:12px 14px;background-color:#161F2B;border:1px solid #2A384C;border-radius:8px;">
            <div style="font-size:11px;font-weight:700;color:#7D8FA3;text-transform:uppercase;margin-bottom:6px;">Latest Pointers</div>
            <ul style="margin:0;padding-left:18px;font-size:12px;color:#CBD5E1;">
              {{range .Pointers}}<li>{{.}}</li>{{end}}
            </ul>
          </div>
          {{end}}
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`))

func (r *TemplateRenderer) renderScraperFinished(raw json.RawMessage) (RenderedEmail, error) {
	var d ScraperFinishedData
	if err := json.Unmarshal(raw, &d); err != nil {
		return RenderedEmail{}, err
	}
	category := "Retail Store"
	if strings.EqualFold(d.TargetType, "brand") {
		category = "Brand Catalog"
	}
	statusTag := strings.ToUpper(strings.TrimSpace(d.Status))
	if statusTag == "" {
		statusTag = "UNKNOWN"
	}
	subject := fmt.Sprintf("[%s] %s Scrape Failed (%.1fs)", statusTag, d.TargetName, d.DurationSeconds)
	if statusTag == "SUCCESS" {
		subject = fmt.Sprintf("[%s] %s Scrape Report - %d Scraped, %d Skipped (%.1fs)",
			statusTag, d.TargetName, d.ScrapedCount, d.SkippedCount, d.DurationSeconds)
	}
	pointers := d.LatestPointers
	if len(pointers) > 3 {
		pointers = pointers[:3]
	}

	html, err := execHTML(scraperFinishedTmpl, map[string]any{
		"Subject":      subject,
		"Category":     category,
		"TargetName":   d.TargetName,
		"Status":       statusTag,
		"Mode":         d.Mode,
		"ScrapedCount": d.ScrapedCount,
		"SkippedCount": d.SkippedCount,
		"Duration":     fmt.Sprintf("%.1f", d.DurationSeconds),
		"Timestamp":    d.Timestamp,
		"StorageKey":   d.StorageKey,
		"UntilModel":   d.UntilModel,
		"ErrorMessage": d.ErrorMessage,
		"Pointers":     pointers,
	})
	if err != nil {
		return RenderedEmail{}, err
	}
	plain := fmt.Sprintf("=== %s Scraping Summary ===\nCategory: %s\nStatus: %s\nScraped: %d\nSkipped: %d\nDuration: %.1fs\nS3 Key: %s\n",
		d.TargetName, category, statusTag, d.ScrapedCount, d.SkippedCount, d.DurationSeconds, d.StorageKey)
	return RenderedEmail{Subject: subject, HTMLBody: html, PlainTextBody: plain}, nil
}

// --- 7. Scraper Batch Report ---

type BatchScrapeData struct {
	BatchType       string                `json:"batch_type"`
	Status          string                `json:"status"`
	TotalTargets    int                   `json:"total_targets"`
	TotalScraped    int                   `json:"total_scraped"`
	TotalSkipped    int                   `json:"total_skipped"`
	DurationSeconds float64               `json:"duration_seconds"`
	FinishedAt      string                `json:"finished_at"`
	Targets         []ScraperFinishedData `json:"targets"`
}

var scraperBatchTmpl = template.Must(template.New("scraper_batch").Parse(`<!DOCTYPE html>
<html lang="en" dir="ltr">
<head><meta charset="utf-8" /><title>{{.Subject}}</title></head>
<body style="margin:0;padding:0;background-color:#080B10;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#E6EDF3;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#080B10;padding:32px 14px;">
    <tr><td align="center">
      <table role="presentation" width="660" cellspacing="0" cellpadding="0" border="0" style="max-width:660px;width:100%;background-color:#10161F;border:1px solid #222E3F;border-radius:16px;overflow:hidden;">
        <tr><td height="4" style="background-color:#E9B949;font-size:0;line-height:0;">&nbsp;</td></tr>
        <tr><td style="padding:20px 26px;background-color:#141C27;border-bottom:1px solid #1E2836;">
          <div style="font-size:11px;font-weight:800;letter-spacing:1.2px;color:#22D3EE;text-transform:uppercase;"><span style="text-transform:none;">la<span style="color:#E9B949;">P</span>ick</span> SCRAPER · BATCH REPORT</div>
          <h1 style="margin:6px 0 0 0;font-size:20px;color:#F8FAFC;">{{.BatchLabel}} Ingestion Report</h1>
          <div style="margin-top:4px;font-size:12px;color:#7D8FA3;">Completed in {{.Duration}}s at {{.FinishedAt}} · Status: <strong style="color:#E9B949;">{{.Status}}</strong></div>
        </td></tr>
        <tr><td style="padding:22px 26px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;background:#161F2B;border:1px solid #2A384C;">
            <thead>
              <tr style="background:#141C27;border-bottom:1px solid #2A384C;">
                <th style="padding:10px;text-align:left;font-size:11px;color:#7D8FA3;text-transform:uppercase;">Target</th>
                <th style="padding:10px;text-align:center;font-size:11px;color:#7D8FA3;text-transform:uppercase;">Scraped</th>
                <th style="padding:10px;text-align:center;font-size:11px;color:#7D8FA3;text-transform:uppercase;">Skipped</th>
                <th style="padding:10px;text-align:center;font-size:11px;color:#7D8FA3;text-transform:uppercase;">Status</th>
              </tr>
            </thead>
            <tbody>
              {{range .Targets}}
              <tr style="border-bottom:1px solid #233042;">
                <td style="padding:10px;font-size:13px;color:#F8FAFC;font-weight:600;">{{.TargetName}} <span style="font-size:11px;color:#7D8FA3;">({{.Mode}})</span></td>
                <td style="padding:10px;text-align:center;font-size:13px;color:#34D399;font-weight:700;">{{.ScrapedCount}}</td>
                <td style="padding:10px;text-align:center;font-size:13px;color:#F87171;">{{.SkippedCount}}</td>
                <td style="padding:10px;text-align:center;font-size:12px;color:#E9B949;font-weight:700;">{{.Status}}</td>
              </tr>
              {{end}}
            </tbody>
          </table>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`))

func (r *TemplateRenderer) renderScraperBatch(raw json.RawMessage) (RenderedEmail, error) {
	var d BatchScrapeData
	if err := json.Unmarshal(raw, &d); err != nil {
		return RenderedEmail{}, err
	}
	batchLabel := "Retail Stores"
	if strings.EqualFold(d.BatchType, "brand") {
		batchLabel = "Brand Catalogs"
	}
	statusTag := strings.ReplaceAll(strings.ToUpper(strings.TrimSpace(d.Status)), "_", " ")
	if statusTag == "" {
		statusTag = "UNKNOWN"
	}
	subject := fmt.Sprintf("[%s] %s Scrape Complete - %d Ingested, %d Skipped (%.1fs)",
		statusTag, batchLabel, d.TotalScraped, d.TotalSkipped, d.DurationSeconds)

	html, err := execHTML(scraperBatchTmpl, map[string]any{
		"Subject":    subject,
		"BatchLabel": batchLabel,
		"Status":     statusTag,
		"Duration":   fmt.Sprintf("%.1f", d.DurationSeconds),
		"FinishedAt": d.FinishedAt,
		"Targets":    d.Targets,
	})
	if err != nil {
		return RenderedEmail{}, err
	}
	var pb strings.Builder
	fmt.Fprintf(&pb, "=== %s Ingestion Report ===\nStatus: %s\nTotal Scraped: %d\nTotal Skipped: %d\nDuration: %.1fs\n",
		batchLabel, statusTag, d.TotalScraped, d.TotalSkipped, d.DurationSeconds)
	for _, t := range d.Targets {
		fmt.Fprintf(&pb, "- %s (%s): %d scraped, %d skipped [%s]\n", t.TargetName, t.Mode, t.ScrapedCount, t.SkippedCount, t.Status)
	}
	return RenderedEmail{Subject: subject, HTMLBody: html, PlainTextBody: pb.String()}, nil
}

// --- Shared Helpers ---

func execHTML(t *template.Template, data any) (string, error) {
	var buf bytes.Buffer
	if err := t.Execute(&buf, data); err != nil {
		return "", err
	}
	return buf.String(), nil
}

func isArabic(lang string) bool {
	return !strings.EqualFold(strings.TrimSpace(lang), "en")
}

func langCode(ar bool) string {
	return ternary(ar, "ar", "en")
}

func dirCode(ar bool) string {
	return ternary(ar, "rtl", "ltr")
}

func alignCode(ar bool) string {
	return ternary(ar, "right", "left")
}

func oppAlignCode(ar bool) string {
	return ternary(ar, "left", "right")
}

func greetingText(ar bool, name string) string {
	if ar {
		return fmt.Sprintf("مرحباً %s،", name)
	}
	return fmt.Sprintf("Hi %s,", name)
}

func statusColors(status string) (color, bg, border string) {
	switch strings.ToUpper(strings.TrimSpace(status)) {
	case "RESOLVED", "APPROVED":
		return "#34D399", "#0D2B24", "#1F5E4B"
	case "IN_REVIEW":
		return "#22D3EE", "#0C2730", "#1C596B"
	case "DISMISSED", "REJECTED":
		return "#F87171", "#2D1519", "#692831"
	default:
		return "#F5C95C", "#2A2110", "#664E1D"
	}
}

func formatOptionalEGP(v *float64) string {
	if v == nil {
		return "—"
	}
	return formatEGP(*v)
}

func formatEGP(amount float64) string {
	rounded := int64(math.Round(amount))
	neg := rounded < 0
	if neg {
		rounded = -rounded
	}
	s := fmt.Sprintf("%d", rounded)
	var out []byte
	for i, c := range s {
		if i > 0 && (len(s)-i)%3 == 0 {
			out = append(out, ',')
		}
		out = append(out, byte(c))
	}
	if neg {
		return "-" + string(out) + " EGP"
	}
	return string(out) + " EGP"
}

func ternary(cond bool, a, b string) string {
	if cond {
		return a
	}
	return b
}
