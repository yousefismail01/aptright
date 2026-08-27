---
name: ship
description: Push, confirm Vercel actually built it, and verify the change is live on the real site. Use to deploy anything that should appear on aptright.com.
disable-model-invocation: true
---

# Ship

Push a change and prove it reached production. Twenty-four commits went out in a
day here; the step that gets skipped is always the last one.

**The failure this exists for:** commit `d034457` was pushed and Vercel never
built it. `git push` reported success, the deployment list did not grow, and the
site served the previous build. It was found only because a verification curl
came back wrong. A push is not a deploy.

---

## 1. Before pushing

```bash
pnpm -C apps/web typecheck && pnpm -C apps/web test
```

Both must pass. There is no CI, so this is the only gate.

**If the change touches scoring, SQL refresh functions, bulk loading, the
contracts package, or copy that quotes a number, run the `invariant-checker`
agent first.** Those are the bugs this codebase actually produces, and none of
them fail loudly.

If a build is needed, stop the dev server first — `next build` overwrites the
`.next` the dev server is serving, and the page 404s its own chunks and stops
hydrating. A hook refuses this, and the hook is right.

---

## 2. Push, then confirm a deployment appeared

```bash
git push origin main
sleep 20 && vercel ls --yes | head -6
```

Compare the newest deployment's age against the push. **If no new deployment
appeared within a minute, the git integration did not fire.** Deploy by hand:

```bash
vercel deploy --prod --yes
```

Do not deploy by hand as a matter of routine. Doing that produces two
deployments per commit and hides whether the integration is working — which is
how the silent failure went unnoticed in the first place.

---

## 3. Wait for it, then check the real page

Poll for the thing that actually changed rather than sleeping a fixed time:

```bash
for i in $(seq 1 20); do
  curl -s --max-time 15 https://www.aptright.com/<path> | grep -q '<the change>' \
    && { echo "live after ~$((i*15))s"; break; }
  sleep 15
done
```

Then verify the specific claim:

```bash
curl -s https://www.aptright.com/b/1020780011 | grep -oE '[0-9]+ out of 100|Heavier than [^<]*'
```

Typecheck and tests say the code compiles. They do not say the page renders, the
ISR cache turned over, or that the commit was the one that got built. Each of
those has failed here.

---

## 4. What a citywide data change needs that a code change does not

Building pages hold a 30 day ISR cache, and **a deployment is what resets it.**
After a scoring change or a bulk load, the data is right and the pages still
serve the old numbers until something redeploys. If nothing else is going out,
push an empty commit rather than waiting a month.

---

## What to report back

- The commit, and whether Vercel built it on its own or needed a hand
- How long it took to go live
- The live figures from a real page — the actual values, not "verified"
- Anything the change implies that has not been done: stale prose quoting a
  constant, a `dataset_versions` row, a percentile refresh
