# Giternia

One square. Each save is a Git commit.

[Open Giternia](https://jamiethompson.github.io/giternia/). The square loads automatically from [world.json](https://github.com/jamiethompson/giternia/blob/world/world.json) on the `world` branch. GitHub Pages serves the app from `main`.

Anyone can watch. To edit, choose **Enable editing** and enter a [fine-grained GitHub token](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens#creating-a-fine-grained-personal-access-token) for this repository with **Contents: Read and write**. After connecting, use **Copy token** to save the reusable version. Paste it into the same field whenever you want to edit again.

You can take the reusable token to another browser or device. It carries the same permissions as the original GitHub token, so keep it private. Revoking the GitHub token also disables the reusable version.

If you have an older token starting with `giternia.v1.`, paste it into Giternia in the browser profile where it was created. Giternia will offer a portable replacement.

Clicking the square commits the new color. Watchers can use **Refresh** to check for updates or wait for the next poll. GitHub can cache public reads for up to a minute. **History** opens the world’s commit log.

## Run locally

Run `python3 -m http.server 8000 --bind 127.0.0.1` and open [localhost](http://127.0.0.1:8000). It opens the same shared world. Use [local preview](http://127.0.0.1:8000/?preview=1) for changes that stay in your browser.

### Enable editing at startup

On localhost, put the reusable token from **Copy token** in `startup.local.json` beside `index.html` and reload. Create the file if needed.

```json
{
  "browserToken": ""
}
```

Git ignores this file. Keep it private and serve the folder on the loopback address above. Giternia loads it only for the default repository and `world` branch on localhost. Clear the value to start in viewer mode again.
