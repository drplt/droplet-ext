# Privacy Policy — Droplet Admin Extension

_Last updated: 2026-12-03_

The Droplet Admin Extension helps Droplet users search their own organization's forms and datasets, look up objects by ID, compare versions of a form, and keep code snippets to paste into the form builder.

## What the extension accesses

- **Your Droplet data, through your own session.** When you run a search, lookup or comparison, the extension calls the Droplet API from the Droplet tab you are signed in to, using the access your Droplet role already has. It cannot see anything you couldn't see in the Droplet app.
- **The address of the active tab**, only on `app.droplet.io`, to choose a sensible default (e.g. Forms when you're on the Forms page) and to link results to the right place.

## What the extension stores

- **The results of your most recent search, lookup or comparison in each tab**, in the browser's session storage. These are cleared when the tab closes or the browser exits. The comparison report window reads from this storage and makes no network requests of its own.
- **Your last-selected object type** (e.g. "Datasets"), in the browser's local extension storage.
- **Code snippets you choose to save**, in the browser's local extension storage, until you delete them or remove the extension. They are not synced to other devices or sent anywhere. **Copy** puts a snippet on your clipboard only when you press it.

All storage stays on your device.

## Files you export and import

From the comparison report you can choose **Save as PDF**, which opens your browser's print dialog, or **Download CSV**. From Snippets you can **Export** your snippets as a JSON file. Each file is saved only where you choose, on your own device. The extension does not upload or keep a copy.

When you **Import** snippets, the extension reads only the file you choose, on your device, and saves its snippets to local extension storage.

## What the extension does not do

- It does not collect, sell or share personal or organizational data.
- It does not send data anywhere other than the Droplet API you are already signed in to.
- It does not use analytics, tracking, advertising or remote code.
- It does not read or store your login credentials or access tokens.

## Contact

Questions about this policy: browser-extension@droplet.io
