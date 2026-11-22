"use client";

export function checkPasswordStrength(password = "") {
  const rules = {
    hasLength: password.length >= 8,
    hasLower: /[a-z]/.test(password),
    hasUpper: /[A-Z]/.test(password),
    hasNumber: /[0-9]/.test(password),
  };

  const score = Object.values(rules).filter(Boolean).length;
  // isStrong = at least 8 chars + a number (2 required rules met)
  const isStrong = rules.hasLength && rules.hasNumber;

  let label = "Too short";
  let color = "bg-red-500 text-red-600";
  let barWidth = "25%";

  if (score === 2) {
    label = "Fair";
    color = "bg-amber-500 text-amber-600";
    barWidth = "50%";
  } else if (score === 3) {
    label = "Good";
    color = "bg-blue-500 text-blue-600";
    barWidth = "75%";
  } else if (score === 4) {
    label = "Strong";
    color = "bg-emerald-500 text-emerald-600";
    barWidth = "100%";
  }

  return { ...rules, score, isStrong, label, color, barWidth };
}

export default function PasswordStrengthMeter({ password = "" }) {
  if (!password) return null;
  const strength = checkPasswordStrength(password);

  const criteria = [
    { label: "At least 8 characters", valid: strength.hasLength },
    { label: "At least one number (0–9)", valid: strength.hasNumber },
    { label: "Uppercase letter (optional, makes it stronger)", valid: strength.hasUpper },
  ];

  return (
    <div className="mt-2.5 space-y-2">
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[11.5px]">
          <span className="text-inksoft font-medium">Password strength:</span>
          <span className={`font-semibold ${strength.color.split(" ")[1]}`}>{strength.label}</span>
        </div>
        <div className="h-1.5 w-full bg-paperdim rounded-full overflow-hidden">
          <div
            className={`h-full transition-all duration-300 rounded-full ${strength.color.split(" ")[0]}`}
            style={{ width: strength.barWidth }}
          />
        </div>
      </div>
      <div className="bg-paperdim/50 border border-line rounded-[4px] p-2.5 space-y-1 text-[11.5px]">
        {criteria.map((c) => (
          <div
            key={c.label}
            className={`flex items-center gap-1.5 transition-colors ${
              c.valid ? "text-emerald-600 font-medium" : "text-inksoft"
            }`}
          >
            <span className={`w-3.5 h-3.5 rounded-full flex items-center justify-center text-[10px] ${
              c.valid ? "bg-emerald-500/15 text-emerald-600 font-bold" : "bg-black/5 text-inksoft"
            }`}>
              {c.valid ? "✓" : "•"}
            </span>
            <span>{c.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
