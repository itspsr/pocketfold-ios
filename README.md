<img src="assets/logo.png" width="54" alt="PocketFold folder and keyhole logo">

# PocketFold · Encrypted file vault for iPhone
[Website](https://itspsr.github.io/pocketfold-ios/) · [Open vault](https://itspsr.github.io/pocketfold-ios/app/) · [MIT License](LICENSE)

Keep selected photos and documents behind a separate passphrase on your iPhone. PocketFold is a small, open-source progressive web app with local encrypted storage, offline access after installation, and no account or analytics. Inspired by the file-storage use case of Samsung Secure Folder. App cloning and separate OS profiles are outside its scope.

![WebKit walkthrough of the vault, import receipt and lock screen](assets/demo.gif)

## Install on iPhone or iPad

1. Open your PocketFold HTTPS deployment in Safari. To host your own copy, upload the contents of the package’s `app/` directory to a dedicated HTTPS origin.
2. Tap **Share → Add to Home Screen → Add**. If offered, enable **Open as Web App**.
3. Launch PocketFold from its icon while online the first time. Create your vault there with a long, unique passphrase. Use that same installed copy for future access.
4. Tap **Import file** and pick a file up to 25 MiB. Lock the vault, reopen it, then use **Export copy** to save a decrypted copy. Try this first with a disposable file.

## Import, lock and reopen

These WebKit captures use two disposable text files. The receipt confirms both imports, and the walkthrough ends with those files visible after unlocking.

<img src="assets/batch-import.png" alt="Two-file import receipt" width="245"> <img src="assets/locked-vault.png" alt="Vault locked after importing" width="245">

[Watch the batch import and unlock GIF](assets/batch-walkthrough.gif)

## Run locally

Requires Python 3. From the repository root, run `python3 -m http.server 8080 --bind 127.0.0.1 --directory app`, then open http://localhost:8080 on that computer. For iPhone access use HTTPS. No build step or runtime dependencies.

## Storage and privacy

Web Crypto derives a non-exportable AES-256-GCM key using PBKDF2-HMAC-SHA-256, 600,000 iterations and a random 16-byte salt. File names and contents are encrypted separately with random 96-bit IVs. IndexedDB holds encrypted records. Manual lock and page-hide events clear the session and file list. Site storage can still reveal item counts and approximate sizes.

Importing leaves the original in its source app. Exports are ordinary decrypted files. Clearing browser data, uninstalling, device loss or forgetting the passphrase can cost you access. Keep independent backups. The hosting operator controls the JavaScript delivered to the device. Use a trusted, dedicated origin. This early release has not received an independent security audit or physical iPhone testing.

![PocketFold import receipt in WebKit](assets/import.png)

## Package and verification

Download the versioned tarball from GitHub Releases and extract with `tar -xzf itspsr-pocketfold-ios-0.3.0.tgz`. Serve the extracted `package/app/` directory over HTTPS. For developers, run `node --test tests/*.cjs` and `npm pack` at the repository root. MIT License.

## Device unlock and imports in v0.2

Unlock the existing vault with its passphrase, expand **Device unlock settings**, and choose **Set up device unlock**. Confirm enrollment with the vault passphrase and a second device prompt. Compatible platform passkeys use the WebAuthn PRF extension to encrypt a local copy of the vault key. The operating system chooses the available verification method. Providers without PRF support can still use the original passphrase. Disabling device unlock removes the local wrapped key. Passkeys may sync through your credential provider, while encrypted files remain in this installation.

Select one or several files to see read progress, encryption, saving and the final saved count. Opening Files or Photos keeps the current session available for up to two minutes so you can select and import without unlocking again. Outside that picker window, backgrounding locks the vault. Leaving the page or reaching the inactivity limit also locks it. Switching away during an active import can interrupt the batch; check the list before retrying. To pick up the update, close all running copies and reopen online. Keep your site data to preserve your existing files.
