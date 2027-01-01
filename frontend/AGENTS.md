<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

- Home opens on the models at browseMapScale, bounded drag; map-world leans by OVERVIEW_TILT, map models keep the low third-person camera (ELEVATION 35°, sims' VIEW_ELEVATION π/5); no grass; kingdom picture and five models only; palace, houses, trees, wall unmounted. Why: owner removed them.
- Map controls use buttons or data-map-control; GameMap skips drag start on both so control gestures never pan the world.
- TelegramProfile reads Mini App user data after hydration for display only; keep it outside the map transform and never trust initDataUnsafe for permissions or financial actions. Why: the header stays screen-fixed without treating unverified client identity as authentication.

- Load the Telegram Mini App script in the root component effect after hydration, not in the document head during SSR. Why: its viewport CSS mutations otherwise cause an HTML hydration mismatch.

- Read the `3d-game` skill before game changes.

- Map models walk only on sim/ground.ts (traced by scripts/ground/build.py), wander via sim/roam.ts; scenery-cover.ts hides them behind scenery by masking the model (SceneryCut), never by repainting map pixels over it; shadowed road the colours miss goes in build.py's `flat` list. Why: flat picture needs traced ground and depth, and repainted copies showed as patches; rerun and re-upload scenery-height on art change.

- The fire dragon flies a round (sim/fire-dragon.ts FIRE_DRAGON_FLIGHT, built by sim/flight-path.ts) inside the palace wall; its height comes from sim/scenery-tops.json (scripts/ground/heights.py, from scenery-height.png), and above the box's room FireDragonCharacter carries the whole box up with a map-space shadow. Why: flight must clear scenery under and in front of it without a larger canvas; rerun heights.py when the art or the route changes.

- Hosting: static site (Cloudflare Pages), backend/ on SKYHOST, MongoDB; no server functions. Why: owner hosts separately; see backend/AGENTS.md.
- No example data anywhere, preview included: name, ID, picture, balances, friends and history show only what Telegram or the backend gives, empty until then, and nothing is paid on screen without the backend; telegram-launch.ts reads Telegram's launch data from the page address so the player is known before Telegram's script loads, and player-sync keeps the last answer on the device (display only), wiping it when Telegram reports another user. Why: owner wants no made-up values, and no wait before the real ones.
- Unmounted features are deleted, not kept (mining and water machines, walking boy, race car, palace pieces went this way). Why: owner wants only what the game shows in the files.

- Each map model's Canvas draws through RenderGate (render-gate.tsx) with `dpr={useModelDpr()}`, `shadowMap()` and `modelUrl()` from game/quality.ts: off-screen models are not drawn, pixels follow the map's scale, and a low device (≤2 GB) loads the `-low.glb` copies and redraws every other frame. Why: seven canvases must run on 1-2 GB phones; a new model follows the same pattern and gets a `-low` copy (gltf-transform simplify, 512 textures, meshopt).
