import { NextResponse } from "next/server";
import {
  sendEmail,
  sendWelcomeEmail,
  sendOrderReceiptEmail,
  sendNidSubmittedEmail,
  sendNidDecisionEmail,
  sendAdminAlertEmail,
} from "../../../lib/email";

export async function POST(request) {
  try {
    const body = await request.json();
    const { action, payload } = body;

    if (!action || !payload) {
      return NextResponse.json({ error: "Missing action or payload" }, { status: 400 });
    }

    switch (action) {
      case "welcome": {
        const { to, name, agentCode } = payload;
        await sendWelcomeEmail({ to, name, agentCode });
        // Automatically alert admin
        await sendAdminAlertEmail({
          type: "NEW_USER",
          title: `New User Registered: ${name || "Unnamed"}`,
          details: {
            "User Name": name || "N/A",
            "Email Address": to,
            "Agent Code": agentCode || "N/A",
            "Registered At": new Date().toLocaleString(),
          },
          actionUrl: "/admin/users",
        });
        return NextResponse.json({ success: true });
      }

      case "nid_submitted": {
        const { to, userName, nidNumber, agentCode } = payload;
        // Email user
        if (to) {
          await sendNidSubmittedEmail({ to, userName, nidNumber });
        }
        // Automatically alert admin
        await sendAdminAlertEmail({
          type: "NID_VERIFICATION",
          title: `Action Required: New NID Verification from ${userName || "User"}`,
          details: {
            "Applicant": userName || "N/A",
            "Agent Code": agentCode || "N/A",
            "Applicant Email": to || "N/A",
            "NID Number": nidNumber || "N/A",
            "Submitted At": new Date().toLocaleString(),
          },
          actionUrl: "/admin/verifications",
        });
        return NextResponse.json({ success: true });
      }

      case "nid_decision": {
        const { to, userName, approved, reason } = payload;
        if (to) {
          await sendNidDecisionEmail({ to, userName, approved, reason });
        }
        return NextResponse.json({ success: true });
      }

      case "order_receipt": {
        const {
          clientEmail,
          clientName,
          agentEmail,
          agentName,
          projectTitle,
          amount,
          deliveryDays,
          dealId,
          trxId,
        } = payload;

        await sendOrderReceiptEmail({
          clientEmail,
          clientName,
          agentEmail,
          agentName,
          projectTitle,
          amount,
          deliveryDays,
          dealId,
          trxId,
        });

        // Automatically alert admin of new payment/order
        await sendAdminAlertEmail({
          type: "PAYMENT_SUBMITTED",
          title: `Payment Submitted: ৳${Number(amount || 0).toLocaleString()} for ${projectTitle}`,
          details: {
            "Project": projectTitle,
            "Amount": `৳${Number(amount || 0).toLocaleString()}`,
            "Client": clientName || "N/A",
            "Agent": agentName || "N/A",
            "TrxID": trxId || "N/A",
            "Deal ID": dealId || "N/A",
          },
          actionUrl: "/admin/payments",
        });

        return NextResponse.json({ success: true });
      }

      case "helpline_feedback": {
        const { type, category, subject, message, rating, name, email, phone } = payload;
        const isHelpline = type === "helpline";
        const title = isHelpline
          ? `Urgent Helpline Request from ${name || email || "User"}`
          : `New Platform Feedback (${category || "General"}): ${subject || "User Feedback"}`;

        await sendAdminAlertEmail({
          type: isHelpline ? "HELPLINE_REQUEST" : "USER_FEEDBACK",
          title,
          details: {
            "Type": isHelpline ? "Helpline / Callback Request" : "User Feedback",
            "Category": category || "General",
            "Subject": subject || "N/A",
            "Rating": rating ? `${rating} / 5 Stars` : "Not provided",
            "Name": name || "N/A",
            "Email": email || "N/A",
            "Phone": phone || "N/A",
            "Message": message || "No message provided",
            "Submitted At": new Date().toLocaleString(),
          },
          actionUrl: "/admin/feedback",
        });

        if (email) {
          try {
            await sendEmail({
              to: email,
              subject: isHelpline
                ? "Plinth Helpline: We received your request"
                : "Thank you for your feedback — Plinth Team",
              html: `
                <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; border: 1px solid #e7e5df; border-radius: 8px; background: #ffffff;">
                  <h2 style="color: #16150f; margin-top: 0;">Hi ${name || "there"},</h2>
                  <p style="color: #525048; line-height: 1.6;">
                    ${isHelpline
                      ? "We received your helpline assistance request. Our support team is reviewing it and will reach out to you as soon as possible via your provided contact details."
                      : "Thank you for taking the time to share your feedback with us! Your suggestions and insights help us make Plinth the best platform for the architecture community."}
                  </p>
                  <div style="background: #fafaf8; padding: 14px; border-radius: 6px; border: 1px solid #e7e5df; margin: 18px 0; font-size: 13.5px; color: #16150f;">
                    <strong>Subject:</strong> ${subject || (isHelpline ? "Helpline Request" : "Feedback")}<br>
                    <strong>Category:</strong> ${category || "General"}<br>
                    <strong>Message:</strong> "${message}"
                  </div>
                  <p style="color: #8e8b82; font-size: 12.5px;">
                    Need urgent help? You can also message our admin team directly via support channels on the website.
                  </p>
                </div>
              `,
            });
          } catch (_) {}
        }

        return NextResponse.json({ success: true });
      }

      case "admin_alert": {
        const { type, title, details, actionUrl } = payload;
        await sendAdminAlertEmail({ type, title, details, actionUrl });
        return NextResponse.json({ success: true });
      }

      default:
        return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
    }
  } catch (err) {
    console.error("[API /api/email] Error processing email:", err);
    return NextResponse.json({ error: err.message || "Internal error" }, { status: 500 });
  }
}

