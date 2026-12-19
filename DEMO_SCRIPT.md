# WarmRoute — demo video script (≤ 3 minutes)

Setup: three browser windows side by side, all at phone size.
- **A — Citizen** signed in as `citizen1@warmroute.demo`
- **B — Officer** signed in as `officer1@warmroute.demo` (a real, non-simulated officer)
- **C — Admin** signed in as `admin@warmroute.demo` → Admin → Demo night

Password for all demo accounts: `WarmRoute@2026`.

| Time | Screen | What to show / say |
|---|---|---|
| 0:00–0:15 | Landing (C, signed out) | "4 °C tonight in Delhi. Some rain baseras are full while others have empty beds. Citizens don't know whom to call." Show the live line: beds free, officers on duty, and the lantern. |
| 0:15–0:30 | Live shelters | Red AIIMS / Kashmere Gate vs green Rohini / Dwarka — the mismatch. Switch to हिन्दी with one tap. |
| 0:30–0:55 | A: Report | Tap the lantern. Permission explainer → pin + landmark auto-filled by Amazon Location → 2 people, *elderly*, *no blanket* → type "do buzurg hil nahi rahe" → the app suggests *Not responding* and shows the **Call 112 first** screen. Continue → Send help. |
| 0:55–1:20 | B: Officer | Officer goes On Duty → full-screen offer with a 60 s ring and a **Hindi voice alert (Polly)**. Accept. A's screen flips to "An officer is coming" with name, NGO, ETA and the moving map marker. |
| 1:20–1:45 | A + B | Officer taps *Arrived*, enters A's 4-digit code → verified. "What would they like? Ask first. Their choice is final." Tap Blanket and Shelter bed — options read aloud in Hindi. |
| 1:45–2:05 | B → manager | Shelter list ranked by route ETA and category (elderly → special care first) → *Hold bed*. In C, open Shelter (or `manager3`) → the incoming card with a 45-minute countdown → *Arrived*. Live dashboard number drops instantly. |
| 2:05–2:25 | C: Admin → Demo night | Press **Start the cold night**: four scripted reports appear; simulated officers accept, one declines (next officer offered), they move every 3 s, verify, hold beds, complete; one report is marked false. |
| 2:25–2:45 | A: Night Sky + Trust | A's new star lights up over the neighbourhood with the officer's thank-you note. *How trust works*: not-found never penalises; 4 false reports → check; 2 verified → "Honor Restored". |
| 2:45–3:00 | Authority | `authority@` → Generate now → EN/HI weekly report + PDF + email; Insights charts; Excel download. Close on the About page: "AI never decides who gets help." Tagline: *Koi bhi raat thand mein akela na guzaare.* |

Fallbacks during recording: if Bedrock is still blocked, everything above works with the deterministic fallbacks (the triage suggestion comes from keyword rules).
