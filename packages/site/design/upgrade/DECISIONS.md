# Running out of voice minutes: decisions

Mockups for review, not product code. `index.html` links every state; each page takes `?state=` and `?theme=`. They load the real stylesheets (`packages/ui/src/tokens.css` and `components.css`, the site's `site.css`, the player's `tokens.css` and `style.css`) by relative path, use the real markup of the player bar, the account menu and the Account page, and show a real frame of "How a cell makes a protein" (`vizmode frame`, both themes). What is new lives in `mock.css`.

Working numbers: 15 free minutes a month (the user's working number), refilling on the 1st; packs of 30 minutes for $5, 70 for $10 and 150 for $20; "low" at 5 minutes, the code's `LOW_VOICE_MINUTES`, about two typical stories.

The aim is that the person who runs out never thinks VizMode broke, is told once in words and then reminded quietly, and can come back days later and find the way to buy without hunting for it.

**What is true of voice coming back,** and what every surface says: lines that showed captions are voiced the next time their story is opened or played after the free minutes refill or more are bought (`Session.revoice`). Nothing voices every story at once.

## The player

**Where:** a pill in the control bar, beside volume, only for the story's owner, and only while it is true. It is never a toast and never a timer. It shows while the state holds and goes when it ends.

| State                                      | Wide bar                                 | Narrow bar (phone, narrow chat) |
| ------------------------------------------ | ---------------------------------------- | ------------------------------- |
| Healthy                                    | nothing                                  | nothing                         |
| Low (5 minutes left)                       | "5 minutes left"                         | voice icon, blue dot            |
| Out, and this story has caption-only lines | "• Captions only", orange dot            | voice icon, orange dot          |
| Bought, this story's lines being voiced    | voice icon (green), "Voicing this story" | voice icon, green               |
| Voiced                                     | nothing                                  | nothing                         |

- **The color:** the pill is the bar's dim ink, like the time. The only color is a 6px dot, so it reads as a status, not an alarm.
- **On a phone:** the pill is a 32px button like the others, with the dot on its shoulder, the same mark as the avatar's badge. Its words become its name and its tip.
- **The sheet:** pressing the pill opens the system's popover, and on a phone its sheet. Playback goes on underneath; it never pauses.
  - **Out:** titled "Captions only, for now". Its text: "Your voice minutes for December are used up, so new lines show captions. Once your free minutes refill on January 1, or once you get more, they're voiced the next time you open or play this story." One primary button, "Get more minutes", which opens Account at `#minutes`.
  - **Low:** titled "Your voice minutes". Its text: "5 of your 15 free minutes are left for December, about two stories. When they run out, new lines show captions until they refill on January 1." The same button, as a secondary one, because nothing has happened yet.
- **The open sheet behaves like the player's other menus** (Chapters, Share): it covers what is beneath it while it is open. The captions stay where they are, on a desktop and on a phone alike.
- **On a phone, the page opens the sheet,** as it opens Share for the framed player, because a frame 200px tall can't hold one. It is the system's sheet, scrim included, as Share's is.
- **In Claude, only the latest reply's view shows the pill.** Earlier views of the same story show none.

## The account menu

- **The badge:** a 9px dot on the avatar's shoulder, ringed in the page's color, only while minutes are low (blue) or out (orange). The button's name says why: "Account, @sam, out of voice minutes".
- **The menu row:** "Voice minutes" sits first under the handle, with "5 minutes left" or "None left until January 1" beneath it. It leads to Account at `#minutes`. It is there only while the badge is.
- **What the badge is for:** it is the reminder that lasts, for someone who passed on buying and comes back days later. It stays until minutes refill or are bought, and it is on every page of the site.

## The Account page

The existing Voice minutes section, with three changes:

- **Low:** "5 of 15 minutes left", and the free minutes stat's hint becomes "About two stories' worth. Refills on January 1."
- **Out:** today's attention-tone line ("You're out of minutes. New lines play with captions until…") becomes a plain hint: "Until your free minutes refill or you buy minutes, new lines show captions. Then they're voiced the next time you open or play their story." The empty bar and "0 of 15 minutes left" already say it calmly.
- **Bought:** once the minutes have arrived, the note reads "Thank you. Your 70 minutes are here. Lines that showed captions are voiced the next time you open or play their story." Today the note says the minutes will appear, and the History line says they did.

The packs, the code field and the quiet reason to buy are unchanged.

**Auto top-up is gone.** Billing moves to Stripe Managed Payments (#182), which drops auto top-up. The low state's notice takes its place: the pill, the badge and the menu row at 5 minutes left.

## Claude's side

The readout already says the voice line once while a pause lasts (`voiceNote` in `packages/mcp/src/usage/usage-text.ts`). The proposed wording follows. It is not changed in code.

**Paused (out):**

```
voice: paused: the user's voice minutes are used up (this month's free 15, and none bought), so new lines show captions in the player. Once the free minutes refill on January 1, or the user gets more at https://vizmode.ai/account#minutes, those lines are voiced the next time the story is opened or played. Tell the user once in this conversation, in one sentence beside your answer, with the date and the link; don't repeat it in later replies, and keep building.
```

**Low:**

```
voice: low: about 5 minutes of voice left this month (about two stories); past that, new lines show captions until the free minutes refill on January 1 or more are bought. The player shows this; mention it only if the user is about to make something long, once, and keep building.
```

**A guide sentence** for `scene_guide`, under narration:

> When a readout's voice line says paused, tell the user once in the conversation, in one plain sentence beside your answer: what happened, when minutes refill, and where to get more. Don't apologize, don't repeat it in later replies, and keep building; the player shows it too.

`chat.html` shows the result: the first reply after the pause says it in one sentence ("Once the minutes refill on January 1, or once you get more at vizmode.ai/account, they're voiced the next time you open or play the story."), and the next reply doesn't.

## Visitors

Nobody but the owner sees any of this. On a published or shared story, a visitor's player has no pill, no sheet and no badge. Lines without voice show captions, as they do today, with nothing said about why.

## Deliberately left out

- **Interruptions:** no toast, no modal on a desktop, no banner over the scene, no interstitial before playing, and no pause.
- **Pressure:** no countdown, no "upgrade" wording, no exclamation marks, and no guilt ("support us").
  - The site's existing quiet line about keeping VizMode free stays on Account only.
- **The price in the player:** packs and prices are on Account, one press away. A price in the sheet made it read as a sales prompt, and made it taller.
- **Anything while healthy:** no pill, badge or menu row while minutes are fine.
- **Notices elsewhere:** nothing on the home page or the gallery, and no email.
- **Repeating it in chat:** Claude doesn't say it again on every beat, or in every reply, and only the latest view shows the pill.

## Where the brief's design failed once rendered, and what was done

1. **The labeled pill broke the phone bar.** "Captions only" pushed Share and Fullscreen onto a second row, which the player forbids ("buttons never wrap"). In the site's frame that row would be cut off.
   - **Fix:** narrow bars show the pill as an icon button with the dot.
2. **The captions icon in the pill read as a second CC toggle.** It sat beside the real one.
   - **Fix:** a dot, and the voice icon where the pill is only an icon.
   - **Then, in Claude's view on a phone (about 330px wide):** the icon button left the time too little room, and it was cut mid-figure, "0:3". Bars that narrow now drop the time while the pill shows; the scrubber still shows where the story is.
3. **The sheet covered the captions it explains.** It was worst in Claude's view (about 430px tall), where it covered half the scene.
   - **Tried:** lifting the caption above the open sheet. It put the caption on top of the scene's content (the mRNA boxes), which was worse.
   - **Decided:** no pause and no lift. The sheet covers what is beneath it while open, as Chapters and Share do. On a phone the system's sheet stays, as Share's does.
   - **To keep the covered area small:** two sentences, one button, and no price line.
4. **"A small sheet, not a modal" doesn't hold on a phone.** The system's phone sheet has a scrim. Kept, as decided, for consistency with Share.
5. **"Your stories are being voiced" over-promised, and so did "voiced automatically".** Lines without voice are voiced when their story is opened or played (`Session.revoice`), not all at once, and not at the moment minutes refill or are bought.
   - **Every surface now says so in one sentence:** voiced the next time the story is opened or played, after the minutes refill or more are bought.
   - **The player** says "Voicing this story" while it happens.
6. **The low sheet's title repeated the pill.** "5 minutes left" sat above "5 minutes left".
   - **Fix:** titled "Your voice minutes", with the figures in the text.
7. **On Account, the out state said the refill date twice,** in the attention tone.
   - **Fix:** one calm hint under the stat that already gives the date.
8. **In Claude, every reply's view of the story showed the pill.** It repeated down a long conversation.
   - **Decided:** only the latest reply's view shows it.
9. **The free allowance in the code differs from the working number.** `DEFAULT_PRICING` gives 10 free minutes a month (notebooks/costs.md), and the mockups use the user's working number, 15. Low is the code's `LOW_VOICE_MINUTES`, 5.
