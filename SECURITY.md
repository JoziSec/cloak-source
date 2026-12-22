# Security

JoziSec Cloak handles private files and passwords, so security reports are taken seriously.

## Reporting a problem

Please **don't open a public issue** for a security problem. Use GitHub's private reporting instead: on this repository, open the **Security** tab and choose **Report a vulnerability**. Only the maintainers can see the report.

Useful things to include:

- what the problem is and what an attacker could do with it
- the steps or a file that shows it
- the browser and device you used

You'll get a reply as soon as possible. Once a fix is published, you'll be credited in the release notes unless you'd rather not be.

## What counts

Examples of things worth reporting:

- the app sending any file, file contents, password or personal data off the device
- the app loading code or content from another site
- a cleaned copy that still contains data the app says it removed
- weaknesses in Lock Files (AES-256-GCM with Argon2id; PBKDF2 for files made before v0.2.1) or in the self-opening locked file
- cross-site scripting from a file's contents, a QR code or a file name

Not security problems: the AI-detection results being wrong (they are signals, not proof; please open a normal issue), or attacks that need someone to already control your device or browser.

## Supported versions

Only the latest published version is supported. Installed copies update themselves the next time they are opened online.
