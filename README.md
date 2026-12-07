# Hack 9300 – Team project

Our project for **Hack 9300**, the Dobrich hackathon (11–12 December, Регионална библиотека „Дора Габе“).

> Project name, description and screenshots go here once we start building on Friday.

---

## How we stay in sync (read this first!)

The code lives on GitHub. Each of us has a copy on our own laptop.
**Sync = save my changes + get my teammate's changes + upload mine.**

### First time only (teammate)

1. Accept the invitation email from GitHub (or open github.com/notifications).
2. Install Git: https://git-scm.com/download/win
3. Open PowerShell in the folder where you want the project (e.g. Desktop) and run:

   ```powershell
   git clone https://github.com/cheeseburgermaxer/hack9300.git
   ```

   The first time, a GitHub sign-in window pops up – sign in with **your own** account.
4. Tell Git who you are (once per laptop):

   ```powershell
   git config --global user.name "Your Name"
   git config --global user.email "you@example.com"
   ```

### Every time you work

| When | What to do |
|---|---|
| Before you start working | Double-click **`sync.cmd`** → you get the newest version |
| After you finish something that works | Double-click **`sync.cmd`** → your teammate can get it |
| Every 30–60 minutes during the hackathon | Sync again, both of you |

`sync.cmd` asks *"What did you change?"* – write a few words, e.g. `added map page`.

Prefer typing? The same thing by hand:

```powershell
git add -A
git commit -m "what I changed"
git pull --rebase
git push
```

### Golden rules (so we don't break each other's work)

1. **Sync often.** Small, frequent syncs = almost no conflicts.
2. **Split by files.** Agree who works on which files/pages. Two people editing the same file at the same time is what causes conflicts.
3. **Only sync code that runs.** Don't upload something that breaks the app for your teammate.
4. **Never upload passwords or API keys.** Put them in a `.env` file – it is ignored automatically.
5. **Got a "CONFLICT" message?** Don't panic, nothing is lost. Ask the AI tool: *"I have a git rebase conflict, please resolve it."*

---

## Before submitting (Saturday, 14:00)

- [ ] Make the repository **public** (Settings → General → Danger Zone → Change visibility) so the jury can open it
- [ ] Record the Loom demo video
- [ ] Add the logo
- [ ] Fill in the submission form on hack9300.com
