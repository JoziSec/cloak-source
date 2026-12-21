# Contributing

Thanks for wanting to help. Bug reports, file samples that break the app, and fixes are all welcome.

## The rules that don't bend

These are what make the app trustworthy. A change that breaks one of them won't be merged:

1. **Nothing leaves the device.** No uploads, no analytics, no telemetry, no error reporting to a server.
2. **No outside connections.** No scripts, fonts, styles or images loaded from a CDN or any other site. A library that is needed is copied into `web-app/vendor/` with its licence and added to `web-app/vendor/README.md`.
3. **The original file is never changed.** Tools save a new copy.
4. **No tool asks for a crypto seed phrase or private key.**
5. **Licences must be compatible with GPL-3.0.**

## Reporting a bug

Open an issue with what you did, what you expected and what happened, plus your browser and device. If a particular file causes the problem, say what kind of file it is and where it came from (camera model, app, website). Please don't attach files that contain your personal data.

## Making a change

1. Build: `cd web-app && sh ./build.sh`
2. Run the tests: `sh tests/run_all.sh` (setup is in `tests/README.md`).
3. Keep changes focused: one fix or feature per pull request.
4. Add or update a test when you change how something works.
5. Write any text the user sees in short, plain English.

Go code should be formatted with `gofmt`. New source files start with the same two-line licence header as the existing ones.

By sending a pull request you agree that your contribution is licensed under GPL-3.0-or-later, like the rest of the project.
