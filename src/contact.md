---
layout: layouts/page.njk
title: Contact
permalink: /contact/
description: "Contact WrenConvert by email to report a bug, ask a question or request a file format."
lede: "Found a bug, have a question, or need a format the site doesn't handle yet? Send me an email."
---
## Email

<p class="contact-email"><a href="mailto:{{ site.email }}">{{ site.email }}</a></p>

I read every message myself and try to reply within a few days.

## Follow WrenConvert

New converters and tips are posted on {% for s in site.social %}<a href="{{ s.url }}" rel="me noopener">{{ s.name }}</a>{% if loop.revindex == 2 %} and {% elif not loop.last %}, {% endif %}{% endfor %}. You can also send a message there, but email is the quickest way to reach me.

## Reporting a problem

If a file won't convert, these details help me find the cause quickly:

- the page you were on, for example *HEIC to JPG*
- your browser and device, for example *Chrome on Windows 11* or *Safari on iPhone*
- the exact error message, if one appeared
- where the file came from, for example *iPhone 15 camera* or *exported from Excel*

Please don't email files that contain anything private. WrenConvert never needs your files, which is the whole point of it. If a sample would really help and the file is harmless, mention it and we can work out a way.

## Requesting a format

Tell me which format you want to convert from and to, and what you need it for. Requests that come up often get built first.

## Other things

Business enquiries, corrections to anything written on the site, and licensing questions about the open-source code all go to the same address.
