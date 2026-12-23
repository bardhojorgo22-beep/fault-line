# Fault Line privacy policy

This page covers the Jira and Confluence app first. **The website is covered in its own section at the end**, and the
statements about the app (for example that it uses no cookies) are about the app only.

Last updated: 2026-12-12

Fault Line is a Forge app for Jira and Confluence. It runs on Atlassian's Forge platform. This page explains what it reads, what it stores, and how to remove it.

## What Fault Line reads

When a site admin or user starts a scan, Fault Line reads, as that user and only what that user can open:
- Jira work items: key, title, status, priority, due date, assignee, reporter, labels, time tracking, links between items, and comments (to see who commented).
- Confluence pages, if Confluence is connected: title, space, version authors, comments and links to work items.
- People: Atlassian account IDs and display names of the people on those items and pages.
- For each item, which people may open it, so that each person later sees only items they can open.

## What Fault Line stores, and where

Everything is stored in the app's own Forge storage on Atlassian's platform, separately for each site where it is installed:
- **The saved scan:** the data above, including account IDs and display names. It is kept until the next scan replaces it, or the app is uninstalled.
- **Scan and demo-data job records:** the account ID of the person who started the job, when it started, and how it was started. The last 10 scans are kept.
- **Records of what Fault Line created:** the keys of demo work items and handover tasks, so it can remove exactly those later.
- Small settings and status values, such as the last time the app ran.

Fault Line does not use cookies, analytics or tracking. It does not sell or share data.

## App logs

Forge keeps app logs, and the developers can read them to troubleshoot. Fault Line writes two kinds of log line:
- one line when a scan is saved, with sizes and counts only (for example "snapshot saved: … chars stored, 1 chunk(s), 170 work items");
- an error message when a Rovo agent action fails.

It does not deliberately log account IDs, names or work item content. Atlassian's platform may add its own details to an error. A site admin can turn off the developers' access to these logs, or view and download them, in admin.atlassian.com.

## What Fault Line writes to your site

Fault Line writes to your site only when someone confirms it on screen:
- **Demo data:** fictional work items in a project you choose, labelled `fault-line-synthetic`.
- **Handover tasks:** work items labelled `fault-line-healing`, assigned to nobody.
- **Published findings:** if someone asks for them to be published, findings are stored in Atlassian's Teamwork Graph. They are linked to the work items they mention and visible only to people who can open all of those items.

## No outbound calls

Fault Line makes no network calls outside Atlassian. Its manifest declares no external hosts. Its code calls only Atlassian's Jira, Confluence, Teamwork Graph and Forge storage interfaces. No data from your site is sent to the developers or to any third party.

## How to delete the data

1. **Remove demo data:** in Fault Line, open **Demo data… → Remove demo data**. This deletes the work items it created that still carry the label `fault-line-synthetic`. Deleted work items cannot be restored.
2. **Remove handover tasks:** open **? → About → Handover tasks… → Remove handover tasks**. This deletes the tasks it created that still carry the label `fault-line-healing`.
3. **Uninstall:** in Jira, open **Apps → Manage apps → Fault Line → Uninstall**. Atlassian then deletes the app's Forge storage for that site, including the saved scan, according to Atlassian's Forge data retention rules.

Uninstalling does not delete demo items or handover tasks, because they are ordinary work items. Run steps 1 and 2 first.

## Contact

Questions or deletion requests: open an issue at https://github.com/bardhojorgo22-beep/fault-line/issues.

## The website (fault-line-alpha.vercel.app)

Last updated: 2026-12-23

- **The handover agent** (/agent) works on public repositories only: it reads no cookie and has no GitHub token. During
  a live run, the files and commit subjects the agent reads are sent to Google's Gemini API on its free tier (Google
  may use that content to improve its products, and people may review it), and the run is recorded in Sentry (hosted in
  Germany): prompts, answers, tool results, token counts and timings. Email addresses, and the names and handles found
  in the history, are removed first; from file paths, only full names and handles are. The repository's owner and name
  are sent as they are, and a very short name, or one that appears only inside a file, can slip through. A contributor's
  first name or surname written on its own, in a file or in a commit message, is not removed, so it is sent to Google and
  recorded in Sentry with the rest. Your address is
  kept only as a keyed hash, in memory, to limit how often you can run it. The page sends Sentry one timing span through
  this site's own server.
- **Public repositories** need no sign-in and set no cookie. The server reads the repository's history, and source files
  to find imports, into memory for the scan. Nothing is stored. The page sends the repository's name in the request
  body, not in the address; a script that puts it in the address (`/api/scan?repo=`) leaves it in the ordinary request
  logs the host (Vercel) keeps. To limit how many scans one visitor can start in an hour, your network address is kept as
  a keyed hash, in memory.
- **Private repositories** need a GitHub sign-in through a GitHub App with read-only access to the contents of the
  repositories you choose. The history and source code are read into the server's memory during a scan and not stored.
  The page sends the repository's name in the request body, not in the address, whether or not you are signed in.
- **The sign-in** is kept only in an encrypted cookie in your browser, for at most 8 hours. Signing out revokes it.
- **Results** go to your browser only and are not cached. Contributors are numbered unless you ask for names. Email
  addresses are used in memory to tell authors apart and are never stored or shown.
- No analytics and no tracking. Saved examples are public projects, with no names and no code; the agent's saved runs
  quote short lines of code from permissively licensed public projects.
- To withdraw access: GitHub, Settings, Applications.
