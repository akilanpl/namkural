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
