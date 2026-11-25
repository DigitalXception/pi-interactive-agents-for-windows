# pi-interactive-agents-for-windows

**Async subagents for [pi](https://github.com/badlogic/pi-mono) on Windows.**

Spawn a sub-agent, keep working in your main session, and get the result steered
back when it finishes. Non-blocking. Runs in Windows Terminal split panes, tmux,
or a detached background process — picked automatically.

```
        ╭──────────────╮
        │      pi      │
        ╰──────┬───────╯
               │  subagent("scout", "...")
               │  returns immediately
      ┌────────┼────────┐
      ▼        ▼        ▼
   ┌──────┐ ┌──────┐ ┌──────┐
   │scout │ │worker│ │research│
   └──┬───┘ └──┬───┘ └──┬───┘
      └────────┼────────┘
               ▼
     result steered back
     as a new turn
```

```
                                 ░░░███████████████░░░░
                           ░██████████████░░░░░░█░█░░█░████░░
                      ░░███░█░░░░░░░░░░ ░░░░          ░ ░░░█░░██░░
                  ░░████░░░   ░░███░░░░                    ░░░░░░░░█░░
                ░████░░ ░      ░█░░░░█░░       ░ ░░          ░  ░░░░░░█░░
             ░███░░░  ░░        ░░░██░░        ░░░░░           ░     ░░░██░
           ░████░     ░      ░░░  ░░░░ ░        ░     ░          ░░    ░░░░█░
         ░████░░░  ░░          ░░          ░░░░    ░                ░    ░░░░█░
       ░████░░░                  ░░░░░░░░█████░░░░█░░░░            ░░░     ░█░██░
      ░███░░░  ░░░           ░░░░░░░░   ██░ ░██  ░░░░░░░░░░                 ░░████
     ████░░    ░░         ░░░  ░█░░█░░  ░░░███░ ░░█░░░░   ░█░░         ░      ░████
    ████░  ░░  ░░     ░ ░█░     ░░░░░    ░░███░    ░ ░     ░░░░░                ░░██
   ██░░░░ ░   ░░░░     ░              ░░   ░  ░░ ██          ░░ ░       ░░      ░█░██
  ███░░░     ░█░░    █░ ░░       ░  ░░░░   ░  ░████░░░ ░░        ░░             ░░████
 ░████░      ░░░    █   ░     ░░█░░██░██░ ░░  ███░░█████░░░ ░ ░░   █      ░    ░░░████░
 █░█░ ░      ░░    ██░░░░░░░░░███░░  ░ █     ░██░░  ░░████░░░░░░░░███     ░  ░░  ░░████
░█░░█  ░          ░░█░███░░░ ░░░   ░  ░█░░ ░ █████░░░ ░░ ░░    ░░░█░░█         ░░░░░███░
██░░   ░░         ██   ░    ░░    ░ ░░ ░   ░ ████░██░░ ░░░█░    ░  ░██        ░░ ░░ ████
███░░░      ░     ░         █░   ░ ░░░░  ░████████░██░░ ░░░█░░░░░   ░█░   ░       ░░█░██
███░ ░  ░         ░     ░   █ ░  ░ █░░   ░████░ █████░░ ░░░█         ░░   ░░        ░███
██░░░      ░░     ░         █    ░ ░░    ██░██   ████░░ ░ ░█ ░░      ░░            ░█░██
██░░       ░░     ░      ░░ ░█ ░   ░  ░███░░░░██  ░█░░░░░░█░░░░    ░░█              ░░██
░█░░░░     ░      ░░░       ░░░   ░░ ░███████████  ██ ░ ░█░░░       █░   ░░░ ░     ░░░█░
 █░░░              ░░       ░░░█░ ░░██░░█░░██░░░░░░██░ ░█░          █        ░  ░░░████
 ░█░░░░             ░           ░░ ░█░ ░░░░░░░█░░░░░████░         ░█             ░░███░
  ██░█░░    ░░       ░░        ░   ██░░░░░░░░░░░░░░░████░  ░   ░░░█░░            ░████
   ████░    ░          ░░█░    ░ ██░    ░░░░░░█░     ░███░   ░░░█░░░ ░░        ░░████
    █░██░░  ░░░    ░    ░░░░  ░░█░    ░          ░    ░███░ ░██░░░░ ░░        ░░█░██
     ████░ ░  ░            ░░██░     ░          ░░░    ░░██░░░░░░░░░░      ░░░██░██
      ░█████░          ░     ░░░░░  ░             ░░░░░░░░░ ░ ░ ░░ ░       ░░█████
       ░████░░░    ░   ░  ░   ░░  ░░░░░░░░░░░░░░░░░░░░░    ░ ░ ░    ░ ░ ░░░█████░
         ░████░░░      ░      ░       ░░         ░       ░░░░ ░   ░ ░  ░ ░████░
           ░████░█░ ░   ░  ░ ░  ░ ░░         ░         ░       ░ ░ ░░░░█████░
             ░█████░█░ ░  ░ ░  ░░ ░░░  ░░      ░░░      ░         ░░██████░
                ░█████░█░░░░░ ░░  ░ ░   ░  ░░░░░░             ░░░█░████░░
                  ░█████████░░░░░░   ░░░░    ░░░         ░░░░░███████░
                      ░██████████░██░░░░░░░░░░ ░░░ ░░░░░█████████░
                          ░░████████████████████████████████░░
                                 ░░░░███████████░██░░░░
```

<sub>*"Achamoth" - Rosarium Philosophorum tradition, public domain. Rendered to ASCII.*</sub>

## Install

```bash
pi install git:github.com/DigitalXception/pi-interactive-agents-for-windows
```

Bundled agents: `scout`, `researcher`, `worker`. Update with `pi update --extensions`.

You stay in control. The sub-agent does the work in its own surface, and its
result comes back to you as a message — not as something you have to go find.

## What you get over plain pi

| | |
|---|---|
| **Tools** | `subagent`, `subagent_message`, `subagent_status`, `subagent_stop`, `subagents_list` |
| **Commands** | `/subagent <agent> <task>`, `/subagents`, `/subagent-models` |
| **Keys** | `ctrl+alt+s` manager · `ctrl+alt+o` child tools widget |
| **Steering** | Message a *running* agent; accepted mid-turn, injected at the next turn boundary |
| **Resume** | `subagent_message` on a finished agent resumes its session |
| **Status** | Live widget with elapsed time, phase, current tool; stall detection |
| **Models** | Per-agent persistent overrides, with a searchable picker |
| **Accounting** | Token usage, context size, and USD cost in every result |

Full reference: **[docs/reference.md](docs/reference.md)**.

## Backends

| Environment | Surface |
|---|---|
| tmux available | tmux pane |
| Windows + Windows Terminal | visible split pane |
| anything else | detached process + `.log` |

Force one with `PI_SUBAGENT_BACKEND=tmux|windows-terminal|process`.

## Acknowledgements

Originally derived from [pi-interactive-subagents](https://github.com/Danu28/pi-interactive-subagents)
by **Amos Blomqvist** and **Danu28**, which traces back to
[HazAT/pi-interactive-subagents](https://github.com/HazAT/pi-interactive-subagents).

Original code is MIT, `Copyright (c) 2026 HazAT` — retained in [LICENSE](LICENSE),
with provenance in [NOTICE](NOTICE). This project is developed independently: it is
not a GitHub fork, not affiliated with or endorsed by the upstream authors, and does
not track upstream releases. See [CHANGELOG.md](CHANGELOG.md).

## License

MIT — [LICENSE](LICENSE) · [NOTICE](NOTICE)
