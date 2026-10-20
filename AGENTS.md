<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Railway recovery uses the shared API layer with a bounded Render timeout and a temporary failure circuit, so Search and Mission AI use the same recovery path.
- Historical fallback reads DataMeet public source through server functions, not seeded train rows; it is explicitly limited to endpoint timetable matches and never asserts live operations or unknown statistics.
