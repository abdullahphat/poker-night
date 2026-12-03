# Abdis Poker Night

No-limit Texas Hold'em for you and your friends, played online in the browser and designed for iPhone.

- Create a table and choose the stakes, from 1p/2p up to £25/£50 or any custom blinds. Then choose the buy-in and the time per move.
- Send the invite link. Friends tap it, enter a name and sit down, with no app to install and no account needed.
- Hands deal automatically whenever at least two players are sat in with chips, and the next hand starts 1 second after every phone has finished showing the last one.
- Up to 9 players. The server shuffles with a cryptographically secure shuffle, and nobody's phone ever receives anyone else's hidden cards.
- Full no-limit rules: blinds, minimum raises, all-ins, side pots, split pots, uncalled bets returned, and heads-up blind rules.
- **Chips:** 10 colour-coded denominations (1p, 5p, 25p, £1, £5, £25, £100, £500, £1k, £5k). Every bet and the pot are drawn as real chip stacks, with the amount shown. The menu has a colour key.
- **Animations:**
  - Hole cards are dealt one at a time around the table.
  - The flop is three separate animations played back to back: three cards are dealt quickly face down onto the same spot, the whole pack flips over side to side (the first card swinging out to the right and the third to the left as it turns, like a real pack with depth) to show its top card for half a second, then that card slides out into the third slot as the middle card slides to the second, and the bottom card stays in the first.
  - Bets fly in front of each player, then slide together into the pot before the next street is dealt.
  - Folded cards go to the muck, and the pot slides to the winner(s).
  - Between hands the table is swept and the dealer button moves on.
- **Sound effects:**
  - A recorded chip sound plays only when someone bets, calls, raises or goes all-in, cut to the length of the chip animation.
  - A quiet recorded double knock plays for a check.
  - The blinds go in one just after the other (the big blind 0.18 s after the small), each with a single chip clack as its chips land: the 3rd clack from your casino chips recording for the small blind, the 1st for the big blind (`sbclack.wav`, `bbclack.wav`).
  - At the end of each betting round, the bets being pushed into the middle play a short clatter of chips (your recording, the clip from 3 seconds in), timed to land with the chips.
  - Every card dealt uses the same recorded paper slide: the hole cards, each flop card, the turn, the river (including the peel-the-river card) and each rabbit-hunt card. It's timed so its loudest moment is the card landing (started part-way into the clip for quicker cards). The flop and rabbit hunt then play a soft paper-on-table slide as the cards slide out onto their spots.
  - **Rabbit hunt** (tap the board after a hand ends early to see the rest): the missing cards (up to five) run out like the flop and in the same time. They're dealt quickly face down onto the first empty slot, the pile turns over and holds, then the cards slide out to their slots, with the same deal sound per card and the flop's slide-out sound.
  - When someone goes all-in, a few seconds of music ease in softly (at half volume) and slowly fade. The music fades out quickly as soon as an opponent acts. It also stops at the next hand, at the win, when you mute and when you leave the page.
  - When the winner collects the pot, a recorded clatter of chips plays as the pot slides over to them (each share of a split pot gets its own, a little softer).
  - Folding, the winner flourish and the your-turn chime are generated in the browser.
  - Every sound is mixed soft and at the same loudness as the chips, never louder.
  - The recordings are in `public/sounds/`.
  - There's a mute button in the top bar. On iPhone, the silent switch also mutes them.
  - **Tap for sound:** iPhones only start sound after a tap. The start screen updates itself to the latest version before you sit down (when the app opens, comes back to the front, and every minute), so your tap on Create or Join switches sound on and a new table never starts silent. If a page does have to reload at a table, a "Tap anywhere for sound" reminder shows until you touch the screen.
- **Speed: Turbo / Normal** (in the menu; the host's setting, and your next tables start at whichever you picked last). Turbo is the fast pace described below. Normal makes every movement 40% slower (cards, flips, chips, the pot going to the winner), except dealing the hole cards, which is the same speed in both, but keeps the moments of rest the same (the flop's half-second hold, the winning-hand highlight, the AI's thinking). In Normal the chips also rest 0.1 s after every move: a closing call lands in front of the player, then everything slides into the middle, and the flop comes 0.1 s after it lands. The server's timing estimates follow the table's speed, so the AI and your turn clock stay in step either way.
- **Pot:** the pot number only counts the chips already in the middle. Bets and blinds in front of players join it when they're pushed in at the end of the betting round. The pot odds tag still counts them, since that's what you'd win.
- **Your favourite emojis first:** the app remembers which emojis you use, on your phone: end-of-hand emotes (separately after a win, a showdown loss or any other hand) and the emojis you send in chat. At the end of a hand, your two favourites for that kind of hand come first, then a suggestion to try. In chat, the emojis that match what you're typing come first, then your most-used.
- **Throwables:** just for fun, any time (in a hand or not). Tap the little 🍌 circle just left of your name box, pick something, then tap a player (everyone else's seat glows; tap anywhere that isn't a player to cancel). Everyone at the table sees it fly from your seat to theirs, with a line at the top saying who threw what at whom. It never affects the game, and you can throw about once a second.
  - **Banana peel:** an empty peel spins over and lands upside down on their name box (stem up, flaps draped over it like a little hat) with a squish, sits there for 3 s, then slides off.
  - **Stack of cash:** a banded bundle hits them and bursts into notes that flutter down around them for 2-3 s.
  - **Horseshoe:** flies in fast, clangs off their head and bounces away; dizzy stars circle their seat for about 2.5 s.
  - **Beer:** a full glass slides across the table, leaving a wet streak, stops beside them with a clink and a slosh of foam, and sits there for 3 s.
  - **Fish:** a fishing rod appears by the thrower and casts at them. Something heavy bites (no fish yet: the rod bends and strains), then a fish bursts up out of their seat in a splash of water drops and dangles from the end of the line by its mouth, swinging and flapping about, dripping, for about 2.5 s, like it's just come out of the water. Then the line snaps.
- **MONSTER POT:** when someone wins a pot of 400 big blinds or more (about 200 bb profit heads-up), everyone at the table sees "MONSTER POT!" slam onto the table in big gold letters with the winner and amount underneath ("Rocky wins £8"). The whole screen flashes gold for a split second as the pot is won, and the table lights up in one bright gold flash, then holds solid gold for 3 seconds while the banner is up, chips shower out of the middle, the table shakes, and there's a deep boom with the nuts shine sound and a big chip clatter. It plays over the pot going to the winner, so it doesn't slow the game, and it uses the blinds at the time (so it works in tournaments too).
- **Nuts shine + winning hand:** the nuts glow stays on its cards, so when you win and the winning five cards lift up with their gold glow, the nuts shine goes with them: one effect, not two in different places.
- **Big effects take turns:** the fireball, MONSTER POT and revenges never play on top of each other (that made phones stutter): each one waits for the one before it to finish (never more than a few seconds). The fire and steam are drawn without blur filters, so they stay smooth on iPhone.
- **🛠 Developer table** (Solo vs AI → Developer): for testing the animations. It's password protected (the server only keeps a SHA-256 of the password; set `DEV_PASSWORD` on the server to change it). Each phone remembers the password once it's worked. You against one AI that only ever checks or calls (so you decide when it's all-in: before the flop, on the flop or on the turn), and both stacks go back to the full buy-in every hand (no bust screen). Tap 🛠 in the top bar (it replaces the invite button) to pick your two cards, the AI's two cards and the whole board (flop, turn, river): tap a spot, then a card; tap a filled spot to empty it; anything left empty is dealt at random. "Deal these next hand" keeps them for every hand until you change them or tap "All random". Ready-made set-ups: river 2-outer, turn 2-outer, runner-runner flush (hits and misses), bluff heartbeat, flopped full house and a set on a dry board.
- **Suckout fire:** only in an all-in runout, when everyone's all-in and nobody has any decisions left. If the turn or river puts someone who was behind into the lead and only 2 or fewer cards in the deck would have done it (a 2-outer or 1-outer), or, when everyone's all-in before the flop, the flop does it against the odds (a flop like that comes 15% of the time or less, e.g. KK flopping a king against AA), the moment the card's face shows (as you peel the river, as the turn flips, or as the flop lands), that card is set on fire with a roar (your fireball recording, `fireball.mp3`): one sharp-edged blaze that traces the card all the way round, licking up both sides, with tall uneven flame tongues roaring up off its top; it jumps between poses in crisp steps (a hand-drawn look), sits in a soft heat glow, burns behind the card so it stays readable, and the card's edges scorch brown as it burns, for about 3 s, with embers drifting up. (It used to be a full-screen fireball.) Then the player who got sucked out on gets **steam** pouring off their seat for 10 seconds (out of both sides like steam out of their ears, with a hiss and an angry red glow). **Runner-runner** (all-in on the flop, or before it): if the turn gives someone who's still behind a new way to get there on the river that they didn't have with one card (a backdoor flush or straight draw coming in, or pairing up so the river can make trips or two pair), the turn card starts to catch fire (small deep-orange flames flickering at its edges and a few embers, then settling down with fewer and fewer flames and sparks), and the river comes as it's dying down (about 1.8 s later) (with a small whoosh: the start of the fireball recording, `fireball_small.mp3`); if the river then gets them there with one of those new outs, that card is on fire (about 7/10 as fierce as it gets): the same sharp-edged blaze, a little smaller, wrapped all the way round the card and roaring up off its top, behind the card so it stays readable (just the card, not the whole screen). The peeled card is held a second so you see it burn, and the fire moves with it into its spot.
- **Sweating a bluff:** when you bet or raise all-in without a pair or a strong draw (a flush draw or an open-ended straight draw) on the flop, turn or river (on the river, draws don't count), or, in cash games only, whenever you go all-in before the flop (shove, raise or call) with anything that isn't a pair, a suited ace, A8 offsuit or better, or KQ, your screen gets a dark red vignette around the edges that pulses with a heartbeat. The heartbeat is your recording (`heartbeat.wav`), and it plays while your opponents decide. The vignette is the only thing on screen. It starts slow (about 55 beats a minute) and speeds up to about 77 the longer they think, pulses once per lub-dub, starts at full strength and fades out straight away (gone by 13 s), and stops the moment the betting's over. Only you see it: it's worked out on your phone from your own cards.
- **Hand history** (the clock icon in the top bar, or menu → Hand history): every hand played at the table is saved (the last 100). The replay is a table view like the game: the felt with everyone in their seat (you at the bottom), their cards, stack and last action, the dealer button, bets in front of each player (placed where they touch nothing), and the board and pot in the middle. Whose move it is glows gold and the winner glows green. **◀ / ▶** step backwards and forwards through every move: blinds, deal, each action, flop, turn, river, uncalled bets returned, the result and any cards shown. **Prev / Next** switch hands, and a **slider** at the top moves through every hand played this session: "Hand 12 of 47" (with the time it was played) follows your finger, and the hand loads when you let go. The title shows how many hands have been played. The list of moves underneath can be tapped to jump to any point. You see your own cards, plus anyone else's that were shown at showdown, turned up all-in or shown with "Show cards"; hidden hands stay face down. The server's history only holds what everyone at the table saw anyway, and your own cards are added only to your copy (`GET /api/history?table=&token=[&no=]`).
- **Instant taps:** your own fold, check, call, bet or raise animates the moment you tap, instead of after the server's reply (which takes 0.1–0.3 s on a phone). When the server's copy of the move arrives it's skipped. If it ever differs, the table settles back on the server's state once the animations finish.
- **The AI visibly thinks:** an AI's check or call shows up 0.2–0.45 s after everything before it has finished on screen, and a bet or raise 0.35–0.75 s after (folds stay quick).
- **Pace in Turbo (no dead time):** every moment is meant to be either someone deciding or something animating. The server's timing estimates match what the phone really plays, so the AI starts thinking the moment the last card lands. The next hand is dealt as the pot reaches the winner (0.1 s after every phone is done). If you were still in the hand and haven't shown, you get about 2 s to show or emote, and tapping either ends the wait at once. The blinds go in one just after the other and the deal starts as the big blind's chips land. When a betting round ends, the bets slide into the middle and the next street is dealt the moment they land (about 0.7 s after a closing call; a closing call's chips fly straight into the pot alongside them). An uncontested pot goes to the winner once the chips have landed in the middle. Your buttons come up as soon as the last move has reached its tail (a check at once, a fold after 0.1 s, a bet as its chips arrive, a turn or river card as its face shows), and your turn clock only starts once your phone has shown everything before your turn (when a hand ends, each phone tells the server how much of the pot's slide it still has to play, so the next hand's first move and clock allow for exactly that). Revenges play the moment they arrive, a beat apart if there are several, with their captions stacked. Only short beats remain: the flop's half-second hold after the flip (kept on purpose) and about 1.2 s to see the winning hand. Tournament banners (Blinds up, knock-outs, Final 3) play over the game instead of pausing it. A revenge plays over the next hand, and if it's your turn while you're covered, the cover clears itself after 1.5 s. The river peel peels itself after 3 s if you leave it.
- **Running out of time:** 10 seconds into your turn (or with 5 seconds left, on a 10 or 15 second clock) a clock's tick-tock plays three times, then two quick high pips, so you know your time is running out. It's cancelled the moment you act.
- **Pre-actions:** while you wait for your turn in a hand, the bottom bar shows what you can pick in advance. With nothing to call: **Check** (cancelled, with a note, if someone bets in front of you) and **Check/Fold** (check if you can, otherwise fold). Facing a bet: **Fold** (never folds when checking is free), **Call** (calls the current bet; cancelled if the bet changes) and **Call any**. Your pick is for that street only and happens the instant your turn comes (no buttons, no chime).
- **Pot odds:** once someone bets or raises and you're in the hand with chips to call, a small tag in the free space above the board cards (clear of the bets and the pot, and sliding aside if a bet on a full table is in the way) shows your pot odds, e.g. "Pot odds 2.5 : 1 · 29%" (the pot to your call, and the share of the time you need to win to break even).
- **Betting:** after the flop, there are presets for 33%, 50%, 75% and Pot. Before the flop, the presets are 2x, 2.5x, 3x and Pot. Each preset shows its amount, and there's a slider and an All-in button.
- **Winner animation:** the winning five cards lift one by one with a gold glow, the rest dim, and a WINNER banner shows the hand and amount.
- **Results table:** tap the small chart button for live buy-ins, stacks and win/loss for every player, including anyone who has left.
- **Going bust:** when you run out of chips, the table fades dark red, and stays that way until you choose one of three buttons in the middle:
  - **Rebuy 100 BB**
  - **Match the chip leader:** rebuy to the same stack as the biggest one at the table.
  - **I'm a pussy 🐔:** leave the table.

  Everyone else sees your seat in red with a "BUST" tag. If you were stacked, the revenge picker comes first.
- **Pounds or big blinds:** tap anyone's name plate, or your own stack under your cards, to switch every amount at the table (stacks, bets, pot, raise sizes, results) between pounds and big blinds. Your phone remembers the choice.
- **Rebuy (topping up):** adds up to 100 big blinds any time you're not playing a hand, but never takes you past the chip leader's stack. If you're short of the leader by less than 100 BB, the button says "Top up to chip leader" and adds just enough to draw level. The chip leader can't top up.
- **Shine:**
  - **Premium hand:** if you're dealt TT or better, or AQ/AK, your two cards glow with a light sweep, sparkles and a "Premium hand" tag.
  - **The nuts:** when the flop, turn or river gives you the best possible hand (and your cards are part of it), the five cards that make it shine with "The nuts".
    It also shines for hands that are as good as the nuts on a safe board:
    - **a set** (your pocket pair plus one on the board) when no straight and no flush is possible;
    - **two pair** using both your cards, when the board isn't paired and no straight or flush is possible (a flush draw doesn't stop it). On a paired board two pair only shines if it's truly the nuts.
    - **any full house** made with your cards (not one that's all on the board), on any street.
    - on the flop or turn, **any straight** when the board isn't paired and no flush is possible, and **any flush** when the board isn't paired and no straight flush is possible, even a small one using just one of your cards.
  - **Sound:** both come with a quiet shimmer (under 3 s, fading out).
  - **Privacy:** this only ever shows on your own phone, so nobody can tell what you hold.
- **Straddle:** a toggle in the bottom bar (and in the menu), for tables of 3+ players. When it's on and you're next after the big blind, you post 2 BB before the cards. Action starts with the player after you, you act last pre-flop, and the minimum raise is to twice the straddle. It stays on until you turn it off.
- **Sit out:** a one-tap toggle in the bottom bar (also in the menu). You sit out from the next hand. Whenever you're sitting out, whether you chose to or the turn timer sat you out, an "I'm back, deal me in" button is always in the bottom bar, even mid-hand or while the table is animating. Any rebuy (top-up, 100 BB or matching the chip leader) also sits you straight back in.
- **Peel the river:** when players are all-in, the river arrives as a big face-down card over the table.
  - **How it works:** drag its corner to bend it up and sneak a look (the big pip shows first). Pull far enough and it flips; let go early and it springs back.
  - **If nobody peels:** it peels itself after 6 s. Players not in the hand watch it peel.
  - **Next hand:** starts as soon as everyone in the hand has peeled.
  - **Drawing dead:** if any player has 0% going into the river, there's no peel; the river is dealt normally.
- **7-2 game:** pick "7-2 game" when you create a table.
  - **Bounty:** win a hand with 7-2 (suited or not) and your cards are turned face up automatically. Every other player dealt in pays you 5 big blinds (or whatever they have left), with a "7-2 bounty!" banner and their chips sliding to you.
  - **Shine:** at a 7-2 table, being dealt 7-2 gets the premium-hand shine.
- **All-in equity:** when players are all-in and the hands are turned face up, each player's chance of winning shows by their cards. It updates as the flop, turn and river land; the leader is in green.
- **See the rest of the board:** if a hand ends before the river, anyone can tap the board to quickly see what the remaining cards would have been. These are the real next cards from the deck, shown dashed.
- **Chat:** tap the speech-bubble button to type messages. Each message pops up above the sender's seat, and unread messages show a red badge. Emoji suggestions sit under the text box, ranked by what you type (e.g. "lol" → 😂, "wtf" → 😲, "hmm" → 🤔, "gg" → GG, "love" → ❤️, "mwah" → 😘, "phew" or "close one" → 😮‍💨).
- **Show cards:** when a hand ends, anyone whose cards weren't shown can tap Show cards. Their cards flip face up for everyone and the table flashes.
  - **Show just one:** tap one of your cards at any time to select it (it lifts slightly and brightens; tap again to deselect). When the hand ends the button says "Show K♦" (or whichever card) and only that card turns face up for everyone; the other stays face down. A small 👁 badge marks the card you've shown, and you can still "Show the other card too" afterwards.
  - **Never mid-hand:** cards can only be shown once the hand is over.
- **Emotes:** at the end of each hand you get 3 emotes that fit how it went. There are 18 in total: 😕 confused, 😡 angry, 😂 laughing, 🥶 freezing, 🔥 on fire, 🤯 head exploding, 🥊 fighting, 🖕 middle finger, 🤮 vomit, 😲 shock, 🤔 thinking, plus four with a caption: 👏 Nice hand, 🤝 Good game, 🙏 Thank you and 😬 Sorry, a gold **GG**, ❤️ and 😘. Each pops up animated above your seat. Send as many as you like.
- **Revenge when you get stacked or lose a big pot:** if you lose all your chips in a hand, or lose a pot of 100 BB or more that you put at least 10 BB into, you get a few seconds to pick a revenge on whoever won it:
  - **💩 Poo:** a hand scoops up a handful and throws it. It splats over their name and cards, and on their phone a brown mush slams into the screen.
  - **Revolver:** six shots their way. On their phone, bullet holes (black voids with black pixel debris) punch through the screen while the table shakes.
  - **💦 Hose:** a jet of water sprays across the table and soaks their screen.
  - **🔪 Knife:** five stabs at their seat. Everyone sees pixel blood on the seat and a pool of it leaking across the felt. On their phone, each stab punches through the screen and blocky red pixel blood gushes down it.
  - **🗑️ Bin:** a bin full of rotten fruit is hurled across the table and lands upside down over their seat. Fruit splats everywhere and juice oozes out. On their phone the bin comes down over their head, so all they can see is the inside of the bin until they lift it off.
  - **👋 Slap:** a big open hand swings across their seat from left to right with a crack and a "SLAP!", leaving a red handprint while their seat spins round with stars circling it. On their own phone the giant hand sweeps across the screen from left to right, leaves a glowing red handprint, and their whole view keeps spinning with stars circling their head until they tap to **shake it off** (a quick head-shake and it settles).
  - **💨 Smoke:** the smoker lights a big cone spliff with a lighter. The cherry glows as they take a long drag, and you see the smoke drawn off the tip into their mouth. Then they blow a thick plume out of their mouth, across the table, that swallows the target's seat in a lingering cloud ("PUFF!"). On the smoker's own phone the spliff is big in their hand at the bottom of the screen and the smoke goes out from there. Everyone else, the target included, sees it at the smoker's seat. On the target's phone the smoke rolls in from the smoker's seat and fills the whole screen ("COUGH!"), swirling until they tap to clear it, when it drifts away.
  - **Their screen:** it stays covered until they tap it away (a tap anywhere on the screen clears any revenge, and the prompt says so; a tap while it's still flying in clears it just after it lands), or fades by itself 10 seconds after the revenge starts. The game carries on either way.
  - **Picker:** each time it offers 3 of the 7 revenges, a different random mix for every bust or big pot. It shows who won and with what, and the winner banner moves up so it stays visible.
  - **Always offered:** every time you lose your whole stack, the picker appears once your phone has finished showing the hand, and you get 12 seconds to choose. The next hand waits for you, for up to 30 seconds. If it has already started (say your phone was locked), you can still take your revenge for a couple of minutes.
  - **Timing:** the game carries on about 4–5 seconds after you pick. Tap "Not this time" to skip.
  - **Sounds:** poo has a fart, a throw and a splat for everyone. The revolver fires 6 shots everyone hears, and the targeted player also hears bullets flying past. The hose sprays for everyone, and the targeted player also hears drowning. The bin lands with a metal clang (and a softer one when it's thumped from inside); the player under it also hears it muffled and booming from inside the bin. The slap is a sharp crack with a whoosh, followed by cartoon tweeting while the head spins. The smoke uses your recording, cut to fit the animation: a lighter flick as the lighter comes up and a second as the tip catches, the crackling drag while the cherry glows, then the long exhale as the smoke goes out.
- **Squid game:** pick "🦑 Squid game" when you create a table. It can be combined with the 7-2 game.
  - **Buttons:** every hand you win in a row earns a "button", shown as a small pink mark on your seat. When someone else wins a hand, everyone else's count goes back to 0, and a chopped pot resets everyone to 0.
  - **Penalties:** at 3 in a row, every other player dealt in pays you 1 BB. It's 2 BB at 4, 4 BB at 5, 8 BB at 6, and it keeps doubling. A pink "3 in a row!" banner shows, and the chips slide over to you.
- **Solo mode:** on the start page, choose "🤖 Solo vs AI" under "Who's playing". Pick 1 (heads-up), 2, 3 or 5 AI opponents and an opponent type, then tap "Deal me in". You're dealt in within a few seconds using the stakes, buy-in and game options you chose. Friends can still join with the table link later.
- **Tournament:** in solo mode, choose "🏆 Tournament" under Format, then "Start the tournament".
  - **The table:** a full table of 9, you and 8 AIs.
  - **Difficulty:** pick Easy, Medium or Hard (instead of an opponent type). Easy puts 1–2 REGs (the GTO-style AI) in the field, Medium 3–5 and Hard 6–8. Any other seats are a random mix of TAG, NIT, LAG, FISH and MANIAC (each type before any repeats), and the field and seating are shuffled fresh for every tournament, including "New tournament", which keeps your difficulty. Everyone starts with 10,000 chips, and amounts show as chips rather than pounds.
  - **Blinds:** start at 50/100 and go up every 90 seconds. The big blind goes 100 → 150 → 200 → 300 → 400 → 600 → 800 → 1,000 → 1,200 → 1,600 → 2,000 → 3,000 → 4,000 → 6,000 → 8,000 → 10,000 → 12,000 → 16,000, then stays there (the small blind is always half). New blinds start with the next hand, with a gold "Blinds up" banner.
  - **Ante:** every hand, everyone dealt in antes 0.1 big blind (10 chips at 50/100, rising with the blinds) before the blinds. The antes fly straight into the pot, so it starts with something in it. An ante isn't a bet, so it doesn't change what anyone has to call. A player who can't cover it is all-in for what they have.
  - **Top bar:** shows the level, a countdown to the next one, the blinds and how many players are left. The clock pauses while you're away from the app.
  - **No rebuys:** when someone runs out of chips they're knocked out, with a banner showing their finishing place. If two go out in the same hand, whoever started the hand with more chips finishes higher. Sitting out doesn't stop the blinds: you're dealt in and folded. Quitting counts as being knocked out.
  - **AI revenge:** when an AI is knocked out or loses a big pot, it's a 50/50 whether it takes revenge, and if it does, it happens straight away.
  - **Final 3:** when it's down to the last three, a gold "FINAL 3" banner names them and the table fades from green to gold for the rest of the tournament ("Heads-up" if two go out at once and it jumps straight to two).
  - **When you're knocked out:** once the hand has played out (and you've had your revenge pick, if you were stacked), you get the "You're out" screen with where you finished, and **Try again** (a fresh tournament) or **Quit**. If you were the last person in it, the tournament just ends there: the AIs don't play it out and there's no podium. If friends are still in, the game carries on for them behind your screen.
  - **The end:** the last player with chips wins. If that's a person, a podium shows 1st, 2nd and 3rd (with confetti if you won) and where everyone finished, with "New tournament" and "Exit". If an AI wins, the people just get their "You're out" screen.
  - **Standings:** the chart button shows everyone still in by chips, then everyone knocked out by finishing place.
- **Player profiles (for practising exploits):** in solo mode, pick an opponent type, or "🎲 Mixed" for a different type in every seat. The host can also add any type from the menu. Each AI wears a badge showing its type.
  - **🧠 REG:** an estimated GTO style (see below). Balanced and hard to exploit.
  - **🦈 TAG (tight-aggressive):** tighter than GTO, bets value and strong draws hard, few pure bluffs. Steal its blinds, and fold marginal hands to its raises.
  - **🪨 NIT (tight-passive):** plays very few hands and mostly calls. It folds too much, so bluff it; when it raises, believe it.
  - **🔥 LAG (loose-aggressive):** wide opens, light 3-bets, lots of semi-bluffs. Call down lighter and trap it.
  - **🐟 FISH (loose-passive):** limps and calls far too much, and rarely raises or folds. Value-bet thin and big, and never bluff it.
  - **🤪 MANIAC:** raises almost everything, overbets and bluffs constantly. Let it bluff into you.
  - **Measured over 3,000 simulated 6-player hands:**

    | | VPIP | PFR | Aggression | Folds to a bet |
    |---|---|---|---|---|
    | 🧠 REG | 20% | 14% | 1.5 | 35% |
    | 🦈 TAG | 19% | 14% | 2.0 | 42% |
    | 🪨 NIT | 16% | 8% | 0.7 | 54% |
    | 🔥 LAG | 37% | 30% | 3.1 | 46% |
    | 🐟 FISH | 53% | 5% | 0.2 | 11% |
    | 🤪 MANIAC | 58% | 45% | 9.2 | 30% |
- **After the flop, with good hands:** with top pair or better (an overpair, two pair with both cards, a set, trips, or a straight or better using their cards) or a draw of 8+ outs, **FISH and MANIAC** always take the aggressive line: they bet when it's checked to them and raise when they face a bet. **TAG and LAG** do it about half the time, tapering with strength: AK on a K-high board 100%, K2 about 5% (by kicker in between); overpairs 62% (the lowest) up to 100% (aces); two pair, sets and better 100%; draws from 25% (8 outs) up to 90% (big combo draws). When they don't, they check or call.
- **3-betting (REG, TAG and LAG):** facing a single open, they 3-bet the same range: ATs+ KJs+ QJs JTs, AQo+, half of KQo and TT+ (about 7% of hands) against the earliest possible open, getting steadily wider the later the opener sits, up to 20% for the big blind against a small-blind open (6-handed: UTG 7%, MP 10%, CO 13.5%, button 17%, small blind 20%). The extra hands come in strength order (the rest of KQo first, then pairs and strong aces), mixed at the edge. NIT, FISH and MANIAC keep their own 3-bet styles.
- **REG in detail (estimated GTO):** it's based on the principles solvers find. A real solver needs hours per spot, so this is an approximation.
  - **Before the flop:** it opens a linear range (the top hands by strength) that widens by seat: 13% under the gun, 26% hijack, 39% cut-off, 52% button, 65% small blind (80% heads-up); at bigger tables every seat four or more from the button opens 13%. Every other type scales its opens from this baseline (TAG about three-quarters of it, NIT under half, LAG one and a half times, MANIAC far more). It mixes its play at the edges of its ranges, 3-bets with the shared range below, and defends the big blind wide.
  - **After the flop:** it estimates everyone's range from the betting. It bets more often when its range is ahead, sizes bets to the board, value-bets its best hands and bluffs its worst in GTO ratios. When you bet, it defends at least the "minimum defence frequency".
- **AI opponents:** the host can tap "🤖 Play against AI" when they're alone, or "Add an AI player" in the menu (as many as there are seats). Each AI is marked 🤖 and has its own playing style.
  - **Fair play:** it only knows what a real player would: its own cards, the board and the betting.
  - **How it plays:** it raises good hands, folds bad ones, weighs pot odds and bluffs now and then.
  - **Speed:** a fold takes just as long as the fold animation plus a tiny, varying extra (usually almost nothing, sometimes a beat, now and then a short hesitation); checks and calls come quickly; bets, raises and all-ins get a normal thinking pause, so a bet still feels like a decision.
  - **Between hands:** it rebuys when it's bust, sends the odd emote, and takes its revenge if you stack it.
  - **Removing it:** the host can remove an AI from the menu. AIs leave when the last person does, and nothing deals while no one is connected.
- **Always the latest version:** when you upload an update, every open phone reloads to the new version by itself as soon as it isn't playing a hand.
- **Board size:** the board grows as large as the table allows.
- Turn timer (a player who times out is checked or folded and sat out). Players reconnect after a refresh or phone lock. Also sitting out.
- **Sitting down (Deal me in, Create table, Start the tournament, Take a seat):** the button works the moment the screen appears, shows it's working ("Dealing you in…", "Joining…") and ignores a double tap. The server is on Render's free plan, which sleeps when nobody has played for a while; if it's slow to answer, after 4 seconds a note says it's waking up (this can take up to a minute). While you're sitting down the app never auto-reloads for an update, so the tap isn't lost. If the connection drops, or there's no answer after 75 seconds, you get a clear message and can tap again. Only a table that's closed or full switches the Take a seat button off. These buttons also respond to the first tap on an iPhone even if the page is still gliding after a scroll, and if Render answers with its own "starting up" page while the server wakes, the app quietly retries. If something's wrong (say, no name), the message is scrolled into view and a missing name takes you to the name box.
- **Your last table** box appears straight away when the app opens ("Checking the table…") rather than popping in later, so the page never jumps under your finger; if the table has closed it's removed without moving the rest of the page.
- **Faster loading:** the server sends the page gzipped (about 165 KB instead of 575 KB). It keeps each file in memory once read, and tags every file it sends (ETag), so when the app opens again and checks the page, or the sounds (1.1 MB) are rechecked after their hour in the phone's cache, an unchanged file costs a tiny "not modified" reply instead of a fresh download.
- **Light live updates:** each table update used to carry the last 150 animation events (most of every update). Now the first update on a connection carries them all, and after that each update only carries the events the phone hasn't had yet (about 3 KB instead of 20 KB; a 6-player hand went from about 350 KB to 50 KB). Updates are numbered, so if the connection drops and the browser reconnects by itself it gets exactly what it missed. The phone plays exactly the same animations.
- **Smoother drawing:** amounts are formatted with one shared number formatter (it used to build a new one for every amount, thousands of times a hand), and the bet positions, the nuts shine and the card fire measure everything they need before moving anything, so the phone lays the table out once per frame instead of once per card or bet.
- **Fresh start from the home screen:** an iPhone home-screen app is often restored from memory rather than reloaded, sometimes with an old version or a connection that no longer works. On the start screens, coming back after more than a minute away now reloads the page fresh. It never does this at a table.
- **Version label:** the bottom of the start screen shows "Version xxxxxx" (the server's build stamp, written into the page by the server, so it shows even if the app's code fails), so you can check your phone is on the latest version.
- **Fixed: Create table doing nothing.** With amounts set to show in big blinds (remembered on the phone), the start screen's buy-in labels read the table state before the page had set it up. That stopped the rest of the app's startup, so Create table, Deal me in and the version label never got going. The state is now set up first.
- **Error bar:** if the app's code ever fails on a phone, a red bar at the top says what went wrong, with a Reload button, instead of leaving buttons that do nothing.
- **Rejoin your last table:** the start page remembers the last table you sat at on this phone and shows a Rejoin card at the top. It takes you straight back to your seat, or to the join screen if you'd left. It disappears by itself once the table closes, or tap ✕ to forget it.
- Add it to the iPhone home screen and it opens full-screen like an app. The buttons always sit fully visible at the bottom, and any strip iOS keeps below the app is painted the same dark colour as the button bar. On taller iPhones the table and your cards grow to fill the space.
- Your two cards always sit in the exact centre of the screen, under your name plate; your stack, hand name and equity sit to their right.

Chips are play chips. If you play for anything real, settle up between yourselves: running real-money games through an app needs a gambling licence.

---

## Put it online (about 15 minutes, free)

You need a free **GitHub** account to hold the code and a free **Render** account to run it.

### 1. Put the code on GitHub
1. Sign up at https://github.com and click **New repository**. Name it `poker-night` and click **Create repository**.
2. On the new repository page, click **uploading an existing file**.
3. Unzip `poker-app.zip` on your computer. Open the folder and drag **everything inside it** (`server.js`, `game.js`, `package.json`, `render.yaml`, the `public` and `test` folders and so on) into the upload box. Click **Commit changes**.

### 2. Run it on Render
1. Sign up at https://render.com using **Sign in with GitHub**.
2. Click **New → Web Service** and pick your `poker-night` repository.
3. Check the settings:
   - **Runtime / Language:** Node
   - **Build command:** leave it as Render suggests (or `npm install`). There's nothing to install.
   - **Start command:** `node server.js`
   - **Instance type:** Free
4. Click **Create Web Service**. After a minute or two you'll get an address like `https://poker-night-abcd.onrender.com`. That's your poker site.

### 3. Play
- Open the address on your iPhone in Safari, create a table and tap the **share** button to send the link to the group chat.
- To make it feel like an app, tap Safari's **Share → Add to Home Screen**.

### Things to know about the free plan
- When nobody has used it for 15 minutes, Render puts the server to sleep. The first person to open it afterwards waits about a minute while it wakes up. While a game is open, the phones keep it awake automatically.
- Tables live in the server's memory. If the server restarts (after you update the code, when it wakes from sleep, or occasionally because Render restarts free servers), open tables are closed and you start a fresh one. Hands are short, so this rarely matters.
- For an always-on server with no wake-up wait, switch the service to Render's paid **Starter** plan (about $7/month).

### Updating
Edit or upload changed files on GitHub. Render redeploys automatically within a minute or two.

---

## Run it on your own computer

You need Node.js 18 or newer (https://nodejs.org). No other packages are needed.

```bash
npm start          # then open http://localhost:3000
npm test           # rules tests + 15,000 simulated hands
```

To try it with your phone on the same Wi-Fi, open `http://<your-computer's-IP>:3000` on the phone.

## How it fits together

| File | What it does |
|---|---|
| `profiles.js` | The TAG, NIT, LAG, FISH and MANIAC player types: each plays its style, with its own leaks. |
| `gto.js` | The Pro (GTO-style) AI: pre-flop ranges, range estimates, and balanced betting and defending after the flop. |
| `bot.js` | The AI opponents: hand strength from a quick simulation against random hands, and the betting decisions. |
| `game.js` | The poker engine: deck, betting rules, side pots, hand ranking, tournaments (blind levels, knockouts, podium), and the per-player view that hides other players' cards. It also records a public list of events (deal, bet, collect, flop, etc.) that every phone plays back as animations. All amounts are whole pence. |
| `server.js` | Web server with no dependencies. Serves the page, handles join/create/actions (`POST /api/...`) and pushes live table updates to each phone over Server-Sent Events (`/api/stream`). |
| `public/sounds/` | The recorded sound clips: `chips.wav`, `check.wav`, `draw1-3.wav` (turning the peeled river over), `flopslide.wav` (the flop and rabbit hunt sliding out), `potwin.wav` (collecting a pot), `chipsin.wav` (bets pushed into the middle), `sbclack.wav` / `bbclack.wav` (the blinds), `heartbeat.wav` (sweating an all-in bluff), `fireball.mp3` / `fireball_small.mp3` (the suckout fireball and the turn's embers), `slide.wav` (dealing, turn and river), `allin.mp3` (all-in music), `shine.mp3` and the `rv_*.mp3` revenge sounds. See `README.txt` there. |
| `public/index.html` | The whole iPhone-friendly front end: lobby, table, chips, animations, sound effects, action buttons, raise slider and menu. |
| `test/engine.test.js` | Rule tests plus a fuzz test that plays thousands of random hands and checks no chips are created or lost. |
| `render.yaml` | Optional Render config (Render can also be set up by hand as above). |

### Ideas for next steps
- Save tables to a database so they survive restarts.
- Pre-action buttons (check/fold, call any).
- A native iPhone wrapper (e.g. Capacitor) if you ever want it in the App Store.
