import { NextResponse } from "next/server";
import {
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

