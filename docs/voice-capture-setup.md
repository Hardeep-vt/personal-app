# Voice capture: setup

The 🎙 Capture tab sorts a dictated note two ways, shown side by side:

- **Claude** (Haiku 5.5), through the `capture-sort` Cloudflare Worker.
- **Apple's on-device model**, through an iPhone Shortcut called **MyApp Sort**.

Each one works on its own; set up either or both. Try it first in **Sandbox** mode
(top right of the app) so your real sheet isn't touched.

---

## Part 1: Apple's on-device model (iPhone Shortcut)

Needs iOS 26 with Apple Intelligence turned on
(Settings → Apple Intelligence & Siri).

1. Open the **Shortcuts** app and tap **+** to make a new shortcut.
2. Tap the name at the top and call it exactly **`MyApp Sort`**
   (capital M, capital A, capital S, one space each).
3. Add the action **Use Model** (search "model"; it's under Apple Intelligence).
   - Tap the model and choose **On-Device**.
   - Tap the prompt box, then choose **Shortcut Input** from the variables bar above
     the keyboard. Don't type anything else: the app sends the full instructions.
   - If the action has a "Follow Up" switch, turn it **off**. If it offers an output
     type, choose **Text**.
4. Add the action **Copy to Clipboard**. It should copy the **Response** from step 3
   (it picks it automatically).
5. Add the action **Show Notification** with the text
   `Done. Go back to MyApp and tap Paste Apple's answer.`
6. Tap **Done**.

**Using it:** after **Sort it**, tap **Run on iPhone ▸** in the Apple column.
iOS asks once whether MyApp may open Shortcuts: tap **Open**. When the notification
appears, go back to MyApp (the **◀ MyApp** link at the top-left, or swipe between
apps) and tap **Paste Apple's answer**. Then tap iOS's small **Paste** bubble.

**If something goes wrong:**

| What you see | What to do |
|---|---|
| "Shortcut not found" | The name doesn't match exactly. Rename it to `MyApp Sort`. |
| Apple's answer is about nothing / ignores your note | Open the shortcut, tap ⓘ, turn on **Show in Share Sheet**, set it to receive **Text**, and check step 3 uses **Shortcut Input**. |
| "The answer wasn't JSON" in the Apple column | Apple's model gave a garbled answer. Tap **Run again ▸**. This gets counted in the Compare card. |
| Paste button does nothing | Long-press the small box under it, tap **Paste**, then **Use pasted text**. |
| "This is long for Apple's model" | Apple's model only takes a few thousand words in total. Shorter captures work better. |

---

## Part 2: Claude Haiku 5.5 (Cloudflare Worker)

Done once, from your Mac's Terminal, in your copy of this repo.

### 2a. Get an Anthropic API key

1. Go to **console.anthropic.com** and sign in or sign up.
2. **Billing**: add a small amount of credit (the minimum is fine; each capture costs
   a fraction of a cent).
3. **API Keys → Create Key**. Name it `capture-sort`, copy it, and keep it handy for
   step 2b.4. It's shown only once.

### 2b. Deploy the worker

```sh
git pull
cd cloudflare-worker/capture-sort
npm install
npx wrangler login                 # opens the browser: approve Cloudflare access
npx wrangler deploy                # prints the worker's URL; copy it
npx wrangler secret put ANTHROPIC_API_KEY   # paste the key from 2a
npx wrangler secret put ALLOWED_EMAIL       # type the Google account you sign in to MyApp with
```

`deploy` prints a URL like `https://capture-sort.<your-name>.workers.dev`.

The two secrets live only in Cloudflare and are never in the repo. Only the Google
account in `ALLOWED_EMAIL` can use the worker; anyone else gets "not allowed".

### 2c. Point the app at it

In `src/config.js`, set:

```js
export const CAPTURE_WORKER_URL = 'https://capture-sort.<your-name>.workers.dev'
```

then publish the app:

```sh
cd ../..
npm run deploy
```

(Or send the URL to Claude and it will do this step.)

**If something goes wrong:** the Claude column shows the worker's message.

| Message | Fix |
|---|---|
| "Not set up yet" | `CAPTURE_WORKER_URL` is still empty, or the app wasn't redeployed. |
| "…missing its ANTHROPIC_API_KEY or ALLOWED_EMAIL secret" | Run the matching `npx wrangler secret put` again. |
| "This Google account is not allowed" | `ALLOWED_EMAIL` doesn't match the account you're signed in with. |
| "API key was rejected" | Make a new key in the Console and `secret put` it again. |
| "cannot use this model" | Add credit under Billing in the Anthropic Console. |
| "Google sign-in could not be checked" | Tap the app's ↻, or sign out and back in. |

---

## What gets saved where

- Items you tick and **Save** go into the normal tabs (todos, notes, people,
  interactions, journal_entries), the same as adding them by hand.
- Existing data is only added to: chats are new rows, "add to notes" appends a dated
  line, "fill in" only writes empty fields (tags are merged), journal text is appended,
  and a journal value is replaced only if you tick an item marked ⚠.
- The **captures** tab keeps every capture: the full transcript, both AIs' answers,
  which one you picked and what was saved. The Compare card is worked out from it.
- Before the first save of the day, the app makes sure today's Drive backup exists
  (folder `personal-app-backups`, last 14 kept).

## Updating the worker

When the app learns a new kind of item (for example food, exercise, meditation
and journal entries), the worker's list of allowed answers
(`cloudflare-worker/capture-sort/src/schema.js`) changes too, and the worker has
to be deployed again. Secrets and settings stay as they are.

```sh
cd personal-app            # your local copy of the repo
git pull
cd cloudflare-worker/capture-sort
npm install
npx wrangler deploy
```

Deploy the worker before (or together with) the app. A new worker is safe with an
older app: Claude only returns the new kinds once the app's instructions ask for them.

## Journaling by voice

Say **"Journal"** (or "Journal entry", or "Dear diary") at the start of a sentence,
then talk about your day. Everything after it is saved word for word, with only
"um" and "uh" taken out, in Life > Journal. Claude still picks out any to-dos or
people details from it, and suggests a mood and a few themes. Without the cue word,
Claude spots journal-style talk on its own.
