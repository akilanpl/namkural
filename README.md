# NamKural – நம் குரல்

**A Voice-First Visit-Recording Companion for ASHA Workers.**

NamKural turns synthetic household visit updates into structured drafts, asks for missing details, and saves only after explicit confirmation. It displays the saved visit and follow-up reminder times.

## Run

With Docker and the Compose plugin running, use:

```sh
docker compose up --build
```

Open http://localhost:8000. FastAPI serves the built React app and API on the same port. SQLite data persists in the Compose volume mounted at `/data`. Use `docker compose down` to stop without removing the database volume.

The app starts without an environment file or API keys. Open **Demo**, choose the Tamil example, enter `வர செவ்வாய்.` for the next visit, and confirm with `ஆமாம்` or the affirmative button to save. Built-in rules work without cloud credentials. Browser speech availability depends on the browser and may depend on its speech service.

Sarvam voice and Groq extraction are optional. See [the environment template](.env.example) for server-side settings. Use synthetic data for the demo.

## Verify a release

Run `scripts/test.sh` for the Docker test targets. With port 8000 free, run `scripts/clean_clone_test.sh` to build the committed tree with empty provider keys in an isolated Compose project. It checks health, HTML, JavaScript and CSS, the F01 clarification and confirmation flow, and persistence after restarting the container. It removes only its own test project and volume.

## First run and troubleshooting

NamKural is Tamil-first and includes Today's Work, referrals, and a medicine-kit ledger. For judging, use the synthetic records shipped with the project.

Install Docker Desktop or Docker Engine with Compose v2, start Docker, and make sure port 8000 is free. The initial build needs internet access for images and dependencies. Python, Node.js, and SQLite are built into the application image or build stages.

Press **Ctrl+C** to stop an attached session. For a detached session use `docker compose down`. A normal stop preserves the named `namkural_data` volume mounted at `/data`.

If port 8000 is busy, choose another port and open that port in your browser:

```sh
NAMKURAL_PORT=18006 docker compose up --build
```

```powershell
$env:NAMKURAL_PORT = "18006"
docker compose up --build
```

Optional local configuration is documented in `.env.example`. Set `SARVAM_API_KEY` for cloud transcription and playback. Set `GROQ_API_KEY` and `LLM_PROVIDER=groq` to opt into enhanced interpretation. Keep real keys in your local environment or an ignored `.env`. Without keys, typed Demo and built-in interpretation work. Settings explains unavailable cloud features.

If Docker fails to connect, start the daemon or Docker Desktop. If the build fails, check registry and package network access. If the app stays unhealthy, run `docker compose ps` and `docker compose logs app`. For denied microphone access, check site permissions. If browser recognition is unavailable or its speech service fails, use typed Demo or configure Sarvam separately.

## Demo worker account

A fresh launch opens the voice workspace with a fictional ASHA account active. Open the avatar to view the profile or choose **Switch account / sign out** to see the demo login. The form is prefilled with worker ID `ASHA-TN-DEMO-014` and PIN `0140`. This browser-only demo gate has no server-side authentication and does not protect API access. The PIN is never stored by the app.

Profile details are fictional and masked until explicitly revealed. Workspace activity is read from SQLite and reflects shared totals for all records, without worker-level attribution.

## Hackathon Submission Readiness

Run `docker compose up --build` from the repository root and open
[localhost:8000](http://localhost:8000/). No `.env`, external credentials, or external
database are needed. All external API integrations are optional. Try typed **Demo**
first for a complete keyless visit, from clarification and editable review through an
explicit save. Tamil/Tanglish, Hindi/Hinglish, and English are supported.

- **Voice and review:** Record a household visit, resolve ambiguous beneficiaries, correct
  the transcript or visit draft, and confirm before saving.
- **Care workspace:** Review, complete, reschedule, or cancel follow-ups. Track referrals
  and record medicine-kit movements. The fictional worker profile includes shared workspace totals.
- **Architecture:** React and TypeScript provide the interface. One FastAPI container
  serves the production frontend and API, and SQLite keeps records on the named `/data`
  volume. Built-in rules remain authoritative when optional Groq extraction is enabled.
- **Provider setup:** Sarvam transcription and playback use the optional `SARVAM_API_KEY`.
  Enable optional Groq extraction with `GROQ_API_KEY` and `LLM_PROVIDER=groq`.
  With no keys, the app uses rules and offers browser speech when supported. Typed
  Demo and text responses work without a speech service.

This submission uses synthetic records and demo-only account controls. It is not a
clinical decision tool or a production patient-record system.

See the [hackathon compliance evidence](docs/HACKATHON_COMPLIANCE.md) and
[dialogue state machine audit](docs/STATE_MACHINE_AUDIT.md).

A fresh database starts with three **DEMO** Medicine Kit entries: ORS sachets,
iron and folic acid tablets, and digital thermometers. The quantities are
synthetic opening stock. Existing databases keep their inventory.
