# Design guardrails: avoiding the templated look

Binding rules for every WarmRoute screen. Where the product brief asks for motion, it is a
deliberate signature moment; everywhere else these rules apply: subtle, consistent, purposeful.

Source: a review of 500+ quickly built websites (Reddit, Hacker News, Indie Hackers, Product Hunt,
personal sites). Patterns repeat, mistakes repeat, aesthetic habits repeat. This is a list of the
markers that signal a site was shipped fast and assembled from defaults rather than intention.

## 1. Visual red flags

1. **The purple problem.** Random purple gradient heroes, neon purple text shadows, purple hover
   fills, purple glows, purple accents when the brand isn't purple. *WarmRoute: no purple anywhere.*
2. **Sparkle icons everywhere** in hero text, buttons, pricing cards, footers.
3. **Hover animations on every card:** aggressive lifts, slight rotations, movement that breaks
   alignment, flashlight shadows, bouncing buttons.
4. **Emojis used as UI elements:** instead of icons, in headings, on buttons, as bullets.
5. **Fake testimonials:** AI-looking avatars, "Sarah P.", generic quotes, no title or link, repeats.
6. **Social icons that do nothing:** links to `#`, to a bare twitter.com, or to a 404.
7. **Massive icons with tiny text:** inverted hierarchy that reads as cheap.
8. **Generic fonts with no rhythm:** headings too heavy, body too light, inconsistent line height,
   no spacing rhythm.
9. **Semi-transparent headers** with blur, thin borders and low-contrast text that clash with
   scrolling content.
10. **Bad animation:** off-brand Lottie, wiggles, overshoot bounces, no easing, stuttering scroll
    effects, animations that trigger too early.

## 2. Structural red flags

1. **No loading states:** buttons that don't change during async work, no skeletons, no progress,
   empty gaps while data loads.
2. **Inconsistent component placement:** sizes, padding, alignment and container widths that drift
   from page to page.
3. **Slow server actions:** hanging pages, frozen buttons, lagging animation.
4. **Misaligned grids:** uneven spacing, collapsing margins, drifting sticky elements.
5. **Too many border radii:** 4px here, 12px there, 32px buttons, square images.

## 3. Content and copy red flags

1. **Slightly-off copyright text** ("All right reversed", wrong year, "Made by Me").
2. **Meaningless taglines** ("Build your dreams", "Launch faster", "Where ideas become reality").
3. **Overloaded heroes:** sparkle, emoji, gradient, two buttons, animated card, microcopy,
   background image, shadow and Lottie all at once.

## 4. Technical red flags

1. **Missing meta:** no Open Graph image, a title of "Home", no description.
2. **Broken responsiveness:** overflowing text, odd stacking, over-wide buttons, collapsing layouts.
3. **Non-functional interactive elements:** carousels that don't slide, tabs that don't switch,
   accordions that don't open, modals that never close, toggles that do nothing.

## 5. Pre-ship checklist

Five or more hits means the site reads as templated. WarmRoute's target is zero.

- **Brand and visuals:** purple gradient · sparkle emoji · hover animations everywhere · emojis
  in headings · fake testimonials · massive icons · generic font combos · semi-transparent header ·
  random border radii
- **UX and layout:** inconsistent components · no loading state · misaligned grids · slow
  interactions · sticky header jitter · weird spacing rhythm
- **Technical:** missing OG image · no favicon · non-functional buttons · bad mobile layout ·
  placeholder text left in
- **Copy:** generic taglines · off copyright text · buzzword stacking · no value proposition

## 6. The fix

- Use one spacing scale (WarmRoute: 8-point) for every margin, padding and gap.
- Pick one font pair and one type ramp; apply them without improvisation.
- Standardise border radii (WarmRoute: 8 / 16 / full only).
- Remove most animation; keep only motion tied to user intent or a deliberate signature moment.
- One elevation style, reused.
- Fix mobile before polishing desktop.
- Loading states everywhere: buttons shift into a loading indicator, data areas use skeletons.
- Copy states one clear promise in plain words. Testimonials only if real; footer text correct.
- Test every button, link and toggle. No `#` links, no placeholders, no test text.
- Every page has a title, a meta description, an OG image and a favicon.
- Reduce visual novelty, increase clarity. The fastest route to "premium" is consistency.
