import fs from "node:fs";

const token = process.env.GITHUB_TOKEN;
const repo = process.env.GITHUB_REPOSITORY || "murillodejesus/murillodejesus";
const triggerIssueNumber = process.env.ISSUE_NUMBER;
const triggerAuthor = process.env.ISSUE_AUTHOR;

if (!token) {
  console.error("Missing GITHUB_TOKEN");
  process.exit(1);
}

const headers = {
  Authorization: `Bearer ${token}`,
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
};

function sanitizeMessage(raw) {
  const lines = String(raw || "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#") && !l.startsWith(">"));

  const first = (lines[0] || "Dropped by to say hello! 🧉").slice(0, 90);
  return first
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/\|/g, "&#124;");
}

async function fetchGuestbookEntries() {
  const res = await fetch(
    `https://api.github.com/repos/${repo}/issues?state=all&per_page=50&sort=created&direction=desc`,
    { headers }
  );
  if (!res.ok) {
    throw new Error(`Failed to fetch issues: HTTP ${res.status}`);
  }
  const issues = await res.json();
  const seen = new Set();
  const entries = [];

  for (const issue of issues) {
    if (issue.pull_request) continue;
    const isGuestbook =
      String(issue.title || "").startsWith("[Guestbook]") ||
      (issue.labels || []).some((l) => l.name === "guestbook");
    if (!isGuestbook) continue;

    const login = issue.user?.login;
    if (!login || seen.has(login)) continue;
    seen.add(login);

    entries.push({
      login,
      avatar: `https://github.com/${encodeURIComponent(login)}.png?size=64`,
      profile: `https://github.com/${encodeURIComponent(login)}`,
      message: sanitizeMessage(issue.body),
      date: String(issue.created_at || "").slice(0, 10),
    });

    if (entries.length >= 10) break;
  }

  return entries;
}

function renderTable(entries, lang) {
  if (entries.length === 0) {
    return lang === "pt"
      ? `| Visitante | Mensagem | Data |\n| :--- | :--- | :---: |\n| <img src="https://github.com/murillodejesus.png?size=40" width="28" height="28" alt="murillodejesus" /> **[@murillodejesus](https://github.com/murillodejesus)** | Seja bem-vindo(a)! Clique no botão acima para deixar seu oi 🧉 | 2026-12-14 |`
      : `| Visitor | Message | Date |\n| :--- | :--- | :---: |\n| <img src="https://github.com/murillodejesus.png?size=40" width="28" height="28" alt="murillodejesus" /> **[@murillodejesus](https://github.com/murillodejesus)** | Welcome! Click the button above to sign the guestbook 🧉 | 2026-12-14 |`;
  }

  const header =
    lang === "pt"
      ? "| Visitante | Mensagem | Data |\n| :--- | :--- | :---: |"
      : "| Visitor | Message | Date |\n| :--- | :--- | :---: |";

  const rows = entries.map(
    (e) =>
      `| <img src="${e.avatar}" width="28" height="28" alt="${e.login}" /> **[@${e.login}](${e.profile})** | ${e.message} | \`${e.date}\` |`
  );

  return `${header}\n${rows.join("\n")}`;
}

function replaceBlock(content, marker, replacement) {
  const start = `<!-- ${marker}:START -->`;
  const end = `<!-- ${marker}:END -->`;
  const pattern = new RegExp(`${start}[\\s\\S]*?${end}`);
  if (!pattern.test(content)) return content;
  return content.replace(pattern, `${start}\n${replacement}\n${end}`);
}

async function thankAndCloseIssue(issueNumber, author) {
  await fetch(`https://api.github.com/repos/${repo}/issues/${issueNumber}/comments`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      body: `Thanks for signing my profile guestbook, @${author}! 🧉 Your message has been added to the wall automatically.\n\n*Valeu por passar no meu perfil, @${author}! Sua mensagem já foi adicionada automaticamente ao mural.*`,
    }),
  });

  await fetch(`https://api.github.com/repos/${repo}/issues/${issueNumber}`, {
    method: "PATCH",
    headers,
    body: JSON.stringify({ state: "closed" }),
  });
}

async function main() {
  const entries = await fetchGuestbookEntries();

  if (fs.existsSync("README.md")) {
    let readmeEn = fs.readFileSync("README.md", "utf8");
    readmeEn = replaceBlock(readmeEn, "GUESTBOOK_EN", renderTable(entries, "en"));
    fs.writeFileSync("README.md", readmeEn, "utf8");
  }

  if (fs.existsSync("README.pt-BR.md")) {
    let readmePt = fs.readFileSync("README.pt-BR.md", "utf8");
    readmePt = replaceBlock(readmePt, "GUESTBOOK_PT", renderTable(entries, "pt"));
    fs.writeFileSync("README.pt-BR.md", readmePt, "utf8");
  }

  if (triggerIssueNumber && triggerAuthor) {
    await thankAndCloseIssue(triggerIssueNumber, triggerAuthor);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
