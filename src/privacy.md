---
layout: layouts/page.njk
title: Privacy policy
permalink: /privacy/
description: "WrenConvert's privacy policy: your files are converted in your browser and never uploaded. No accounts. Google Analytics only if you agree."
lede: "The short version: your files never leave your device. Visits are counted with Google Analytics only if you press Accept."
---
<p class="updated">Last updated: {{ page.url | pageDate | humanDate }}</p>

This policy covers the website at {{ site.url | replace("https://", "") }} ("WrenConvert", "the site"), run by [{{ site.author }}]({{ site.authorUrl }}). If anything here is unclear, email [{{ site.email }}](mailto:{{ site.email }}).

## Your files

Files you convert are opened, converted and saved by your own browser, on your own device. They are **not uploaded** to WrenConvert or to anyone else, and I have no way to see them. When you close or reload the page, the files and results are gone from the page's memory.

You can check this yourself: load a converter, switch off your internet connection, then convert a file. It still works, because nothing needs to be sent anywhere.

## What the site stores on your device

- **Your colour theme.** If you switch between light and dark mode, that choice is saved in your browser's local storage so it stays the same next time.
- **A copy of the site's code.** The site's pages, styles, scripts and the converter libraries you use are kept in your browser's cache, so they load faster and work offline. This contains code only, never your files.

You can remove both at any time by clearing this site's data in your browser settings.

WrenConvert does not ask you to sign in and does not fingerprint your browser. The only cookies are Google Analytics cookies, and only if you accept them (see below).

<h2 id="analytics">Analytics and advertising</h2>

To learn which converters people use, the site can count visits with **Google Analytics**, run by Google. It is **off until you choose**: when you first visit, a small box asks whether you agree.

- **If you press Accept**, your browser loads Google's analytics script, which sets cookies (named `_ga…`) and sends Google the pages you visit, your approximate location, your device and browser type, and how you arrived. Google Analytics never receives your files or their contents: files are processed only on your device.
- **If you press Decline**, or ignore the box, no Google script is loaded and no cookies are set.
- You can change your mind at any time with **Cookie settings** in the footer. Declining after accepting removes the analytics cookies from this site.

Your choice is remembered in your browser's local storage. The site shows no advertising. See [how Google uses data from sites that use its services](https://policies.google.com/technologies/partner-sites) and [Google's Privacy Policy](https://policies.google.com/privacy).

## Hosting

The site is served by a hosting provider (currently GitHub Pages). Like any web server, it may record technical information when your browser requests a page, such as your IP address, the page requested and the time, to keep the service running and secure. I don't receive these records for individual visitors. See the [GitHub Privacy Statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement) for details.

## Email

If you email me, I receive your email address and whatever you write. I use it only to reply to you, I don't add it to any mailing list, and I don't share it with anyone.

## Children

The site does not collect personal information from anyone, including children.

## Your rights

Because the site does not collect personal information about visitors, there is normally nothing to access, correct or delete. If you have emailed me and want those messages deleted, ask and I will delete them.

## Changes to this policy

When this policy changes, the date at the top changes too. Big changes will also be mentioned on the home page for a while.

## Contact

Questions about privacy: [{{ site.email }}](mailto:{{ site.email }}).
