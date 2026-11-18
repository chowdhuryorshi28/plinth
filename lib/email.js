// Centralized Email Service for Plinth
// Supports Resend API (via direct fetch), Custom Webhooks, or Dev Console Logging

const RESEND_API_KEY = process.env.RESEND_API_KEY;
const EMAIL_FROM = process.env.EMAIL_FROM || "Plinth <onboarding@resend.dev>";
const ADMIN_EMAIL = process.env.ADMIN_ALERT_EMAIL || process.env.ADMIN_EMAIL || "admin@plinth.market";

/**
 * Base email dispatcher.
 * If RESEND_API_KEY is present, sends via Resend API.
 * Otherwise, cleanly logs the email payload for local development.
 */
export async function sendEmail({ to, subject, html, text }) {
  if (!to) {
    console.warn("[EmailService] No recipient email specified.");
    return { ok: false, error: "Recipient email is required" };
  }

  // If Resend API Key is configured, send real email
  if (RESEND_API_KEY) {
    try {
      const toList = (Array.isArray(to) ? to : [to]).flatMap((item) =>
        typeof item === "string" ? item.split(",").map((s) => s.trim()).filter(Boolean) : item
      );

      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: EMAIL_FROM,
          to: toList,
          subject,
          html,
          text: text || html.replace(/<[^>]+>/g, " "),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        console.error("[EmailService] Resend API error:", data);
        return { ok: false, error: data.message || "Failed to send email" };
      }
      return { ok: true, data };
    } catch (err) {
      console.error("[EmailService] Network exception sending email:", err);
      return { ok: false, error: err.message };
    }
  }

  // Local development / fallback: Log email content to terminal
  console.log("\n=======================================================");
  console.log(`[LOCAL EMAIL DISPATCH]`);
  console.log(`To:      ${to}`);
  console.log(`Subject: ${subject}`);
  console.log(`Time:    ${new Date().toISOString()}`);
  console.log("-------------------------------------------------------");
  console.log(`Preview: ${(text || html.replace(/<[^>]+>/g, " ")).slice(0, 200)}...`);
  console.log("=======================================================\n");

  return { ok: true, mocked: true };
}

// ============================================================
// HTML Email Layout Wrapper
// ============================================================
function emailLayout({ title, content, buttonText, buttonUrl, note }) {
  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f7f7f5; margin: 0; padding: 30px 15px; color: #16150f; }
    .card { max-width: 560px; margin: 0 auto; background: #ffffff; border: 1px solid #e7e5df; border-radius: 8px; overflow: hidden; box-shadow: 0 4px 12px rgba(0,0,0,0.03); }
    .header { padding: 24px 32px; background: #16150f; color: #ffffff; border-bottom: 1px solid #e7e5df; }
    .logo { font-size: 20px; font-weight: 800; letter-spacing: -0.5px; color: #ffffff; margin: 0; }
    .body { padding: 32px; }
    h1 { font-size: 22px; font-weight: 700; margin-top: 0; margin-bottom: 16px; color: #16150f; }
    p { font-size: 14.5px; line-height: 1.6; color: #525048; margin-top: 0; margin-bottom: 16px; }
    .badge { display: inline-block; padding: 4px 10px; font-size: 12px; font-weight: 600; border-radius: 20px; background: #edfbf4; color: #107e4d; border: 1px solid #b7ecd3; margin-bottom: 16px; }
    .badge-amber { background: #fef8ee; color: #b45309; border-color: #fde68a; }
    .badge-red { background: #fef2f2; color: #b91c1c; border-color: #fecaca; }
    .btn { display: inline-block; background-color: #16150f; color: #ffffff !important; text-decoration: none; padding: 12px 24px; border-radius: 4px; font-weight: 600; font-size: 14px; margin-top: 10px; margin-bottom: 20px; }
    .details { background-color: #fafaf8; border: 1px solid #e7e5df; border-radius: 6px; padding: 16px; margin: 20px 0; font-size: 13.5px; }
    .details-row { display: flex; justify-content: space-between; padding: 6px 0; border-bottom: 1px dashed #e7e5df; }
    .details-row:last-child { border-bottom: none; }
    .details-label { color: #76746d; }
    .details-val { font-weight: 600; color: #16150f; }
    .footer { padding: 20px 32px; background: #fafaf8; border-top: 1px solid #e7e5df; font-size: 12px; color: #8e8b82; text-align: center; }
  </style>
</head>
<body>
  <div class="card">
    <div class="header">
      <div class="logo">PLINTH</div>
    </div>
    <div class="body">
      ${content}
      ${buttonText && buttonUrl ? `<div style="text-align: center;"><a href="${buttonUrl}" class="btn">${buttonText}</a></div>` : ""}
      ${note ? `<p style="font-size: 12.5px; color: #8e8b82; margin-top: 20px;">${note}</p>` : ""}
    </div>
    <div class="footer">
      &copy; ${new Date().getFullYear()} Plinth Architecture Marketplace. All rights reserved.
    </div>
  </div>
</body>
</html>
  `;
}

// ============================================================
// 1. Welcome Email (to User)
// ============================================================
export async function sendWelcomeEmail({ to, name, agentCode }) {
  const html = emailLayout({
    title: "Welcome to Plinth",
    content: `
      <h1>Welcome to Plinth, ${name || "Agent"}!</h1>
      <p>Thank you for creating an account on Plinth — the dedicated marketplace for architecture students, designers, and specialists.</p>
      <div class="details">
        <div class="details-row"><span class="details-label">Assigned Agent Code:</span><span class="details-val">${agentCode || "Assigned on profile"}</span></div>
        <div class="details-row"><span class="details-label">Account Status:</span><span class="details-val">Active (NID Verification Required)</span></div>
      </div>
      <p><strong>Next steps to get started:</strong></p>
      <ul style="color: #525048; font-size: 14px; line-height: 1.6; padding-left: 20px;">
        <li><strong>Verify your NID:</strong> Upload your National ID card front and back to unlock project posting and job bidding.</li>
        <li><strong>Complete your profile:</strong> Add your portfolio pieces, CAD/3D software skills, and bio.</li>
      </ul>
    `,
    buttonText: "Verify Your Account with NID",
    buttonUrl: `${process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"}/verify`,
  });

  return sendEmail({
    to,
    subject: "Welcome to Plinth — Complete your NID verification",
    html,
  });
}

// ============================================================
// 2. Order Confirmation & Receipt (to Client and Agent)
// ============================================================
export async function sendOrderReceiptEmail({
  clientEmail,
  clientName,
  agentEmail,
  agentName,
  projectTitle,
  amount,
  deliveryDays,
  dealId,
  trxId,
}) {
  const appUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

  // Email to Client (Receipt)
  if (clientEmail) {
    const clientHtml = emailLayout({
      title: "Payment Receipt & Order Confirmation",
      content: `
        <span class="badge">Payment Confirmed</span>
        <h1>Order Receipt</h1>
        <p>Hi ${clientName || "Client"}, your payment for <strong>${projectTitle}</strong> has been received and held in escrow.</p>
        <div class="details">
          <div class="details-row"><span class="details-label">Project:</span><span class="details-val">${projectTitle}</span></div>
          <div class="details-row"><span class="details-label">Agent:</span><span class="details-val">${agentName || "Assigned Agent"}</span></div>
          <div class="details-row"><span class="details-label">Amount Paid:</span><span class="details-val">৳${Number(amount || 0).toLocaleString()}</span></div>
          <div class="details-row"><span class="details-label">Estimated Delivery:</span><span class="details-val">${deliveryDays} days</span></div>
          ${trxId ? `<div class="details-row"><span class="details-label">Transaction ID:</span><span class="details-val">${trxId}</span></div>` : ""}
        </div>
        <p>Your payment is secure in escrow. Funds will only be released to the agent once you inspect and approve the completed deliverables.</p>
      `,
      buttonText: "Open Project Messages & Work",
      buttonUrl: `${appUrl}/messages`,
    });

    await sendEmail({
      to: clientEmail,
      subject: `Order Receipt: ${projectTitle} (৳${Number(amount || 0).toLocaleString()})`,
      html: clientHtml,
    });
  }

  // Email to Agent (Work Confirmation)
  if (agentEmail) {
    const agentHtml = emailLayout({
      title: "New Order Confirmed",
      content: `
        <span class="badge">New Order</span>
        <h1>You've been hired!</h1>
        <p>Hi ${agentName || "Agent"}, ${clientName || "The client"} has funded the escrow for <strong>${projectTitle}</strong>.</p>
        <div class="details">
          <div class="details-row"><span class="details-label">Project:</span><span class="details-val">${projectTitle}</span></div>
          <div class="details-row"><span class="details-label">Client:</span><span class="details-val">${clientName || "Client"}</span></div>
          <div class="details-row"><span class="details-label">Deal Value:</span><span class="details-val">৳${Number(amount || 0).toLocaleString()}</span></div>
          <div class="details-row"><span class="details-label">Agreed Delivery:</span><span class="details-val">${deliveryDays} days</span></div>
        </div>
        <p>You can now start working on the deliverables and communicate directly with the client in the chat room.</p>
      `,
      buttonText: "View Order & Chat with Client",
      buttonUrl: `${appUrl}/messages`,
    });

    await sendEmail({
      to: agentEmail,
      subject: `You've been hired: ${projectTitle}`,
      html: agentHtml,
    });
  }
}

// ============================================================
// 3. NID Verification Status Updates (to User)
// ============================================================
export async function sendNidSubmittedEmail({ to, userName, nidNumber }) {
  const maskedNid = nidNumber ? "*".repeat(Math.max(0, nidNumber.length - 4)) + nidNumber.slice(-4) : "";
  const html = emailLayout({
    title: "NID Verification Received",
    content: `
      <span class="badge badge-amber">Under Review</span>
      <h1>Verification Under Review</h1>
      <p>Hi ${userName || "there"}, we have received your National ID card verification documents.</p>
      <div class="details">
        <div class="details-row"><span class="details-label">NID Number:</span><span class="details-val">${maskedNid || "On file"}</span></div>
        <div class="details-row"><span class="details-label">Status:</span><span class="details-val">Pending Admin Inspection</span></div>
      </div>
      <p>Our administration team will review your photos and ID details shortly. We will notify you via email as soon as your account is verified.</p>
    `,
    buttonText: "Check Verification Status",
    buttonUrl: `${process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"}/verify`,
  });

  return sendEmail({
    to,
    subject: "NID Verification Received — Under Review",
    html,
  });
}

export async function sendNidDecisionEmail({ to, userName, approved, reason }) {
  const appUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

  if (approved) {
    const html = emailLayout({
      title: "Your Account is NID-Verified",
      content: `
        <span class="badge">Verified</span>
        <h1>Congratulations, your account is verified!</h1>
        <p>Hi ${userName || "there"}, our administration team has reviewed your National ID documents and verified your profile.</p>
        <p>All restrictions have been lifted. You now have full access to:</p>
        <ul style="color: #525048; font-size: 14px; line-height: 1.6; padding-left: 20px;">
          <li>Post projects and hire agents</li>
          <li>Submit offers and take on client work</li>
          <li>Receive a verified checkmark badge on your public profile</li>
        </ul>
      `,
      buttonText: "Go to Dashboard",
      buttonUrl: `${appUrl}/dashboard`,
    });

    return sendEmail({
      to,
      subject: "Your Plinth Account is Now Verified!",
      html,
    });
  } else {
    const html = emailLayout({
      title: "NID Verification Update",
      content: `
        <span class="badge badge-red">Action Required</span>
        <h1>NID Verification Not Approved</h1>
        <p>Hi ${userName || "there"}, our administration team reviewed your National ID submission, but could not approve it for the following reason:</p>
        <div class="details" style="background: #fef2f2; border-color: #fecaca; color: #b91c1c;">
          <strong>Reason:</strong> ${reason || "Document photos were blurry or unreadable."}
        </div>
        <p>Please double-check your NID card number and upload clear, uncropped photos of both sides to re-submit.</p>
      `,
      buttonText: "Re-submit NID Verification",
      buttonUrl: `${appUrl}/verify`,
    });

    return sendEmail({
      to,
      subject: "Action Required: Plinth NID Verification Update",
      html,
    });
  }
}

// ============================================================
// 4. Automated Admin Alert Emails (to Admin)
// ============================================================
export async function sendAdminAlertEmail({ type, title, details, actionUrl }) {
  const appUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  const fullActionUrl = actionUrl ? (actionUrl.startsWith("http") ? actionUrl : `${appUrl}${actionUrl}`) : `${appUrl}/admin/overview`;

  const typeBadges = {
    NID_VERIFICATION: `<span class="badge badge-amber">NID Verification</span>`,
    PAYMENT_SUBMITTED: `<span class="badge badge-amber">Payment Review</span>`,
    DISPUTE_FILED: `<span class="badge badge-red">Dispute Alert</span>`,
    REPORT_FILED: `<span class="badge badge-red">User Report</span>`,
    WITHDRAWAL_REQUEST: `<span class="badge badge-amber">Withdrawal Request</span>`,
    NEW_USER: `<span class="badge">New User</span>`,
    HELPLINE_REQUEST: `<span class="badge badge-red">Helpline Request</span>`,
    USER_FEEDBACK: `<span class="badge">User Feedback</span>`,
  };

  const badge = typeBadges[type] || `<span class="badge">Admin Notification</span>`;

  const detailsHtml = details && Object.keys(details).length > 0
    ? `
      <div class="details">
        ${Object.entries(details).map(([k, v]) => `
          <div class="details-row"><span class="details-label">${k}:</span><span class="details-val">${v}</span></div>
        `).join("")}
      </div>
    `
    : "";

  const html = emailLayout({
    title: `[Admin Alert] ${title}`,
    content: `
      ${badge}
      <h1>${title}</h1>
      <p>This is an automated notification from Plinth platform requiring administrative review.</p>
      ${detailsHtml}
    `,
    buttonText: "Review in Admin Panel",
    buttonUrl: fullActionUrl,
  });

  return sendEmail({
    to: ADMIN_EMAIL,
    subject: `[Admin Notification] ${title}`,
    html,
  });
}

