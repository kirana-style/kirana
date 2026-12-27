---
title: Registries for AI assistants
description: kirana-style ui mcp serves your project's component registries to an AI assistant over the Model Context Protocol, to search, view and install components.
section: tooling
order: 8
keywords:
  [
    mcp,
    model context protocol,
    ai,
    assistant,
    agent,
    registry,
    claude code,
    cursor,
  ]
---

# Registries for AI assistants

`kirana-style ui mcp` is a [Model Context Protocol](https://modelcontextprotocol.io)
server for your project. An assistant that speaks the protocol can search your
registries, read what an item is and what its files hold, and get the command
that installs it, without you pasting any of it in.

It runs over stdio from your project's directory, or from
[a workspace's root](#in-a-workspace), with the `@kirana-style/registry` package
your project already has for [`kirana-style ui`](/docs/tooling/components). Tell
your assistant the command:

```bash
claude mcp add kirana -- npx kirana-style ui mcp   # Claude Code
```

Clients that read a JSON file of servers, such as `.mcp.json` or Cursor's
`.cursor/mcp.json`, take the same command:

```json
{
  "mcpServers": {
    "kirana": { "command": "npx", "args": ["kirana-style", "ui", "mcp"] }
  }
}
```

## Its tools

| Tool              | Gives                                                                                                                                             |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `list_registries` | Your registries, each namespace and its URL, and the project's folder, framework, base and icon library. A registry's headers stay out.           |
| `search_items`    | The items whose name, title or description holds every word of a query, from every registry or those named. An empty query lists every item.      |
| `view_items`      | What each item is and what installing it brings, as `ui view` prints it.                                                                          |
| `get_item_files`  | An item's files with their content, as its registry publishes them.                                                                               |
| `get_add_command` | The `kirana-style ui add` command for those items, written for the folder the server started in, with your package manager or Vite+ where listed. |

The server reads; it never writes to your project. To install, the assistant runs
the command `get_add_command` gives, which writes files as `ui add` always does:
your aliases, your icon library, the lockfile and the check after. Your
`kirana.config` is read again for every call, so a registry you add is seen at
once.

It needs no package beyond `@kirana-style/registry`, and speaks the protocol's
revisions from 2024-11-05 on.

## For your framework and base

A registry can hold an item's markup for many frameworks and bases. The server
answers for yours: a search leaves out the items your framework and base have
no markup for, a view shows the markup you would install, and the files are the
ones `ui add` would write. An item without markup, such as a hook or a style
module, is in every answer.

`search_items`, `view_items` and `get_item_files` take two inputs that ask for
others:

| Input       | Asks for                                                    |
| ----------- | ----------------------------------------------------------- |
| `framework` | Another framework's markup, or `all` for every framework's. |
| `base`      | Another base's markup, or `all` for every base's.           |

Your base belongs to your framework, so a call for another framework gets every
base that framework has, unless it names one. Where an item has no markup for
what was asked, the answer says which frameworks and bases it has.

A search gives its results a page at a time:

| Input    | Is                                                          |
| -------- | ----------------------------------------------------------- |
| `limit`  | How many results a page holds, 50 when the call names none. |
| `offset` | How many results to pass over first.                        |

Each answer carries `total`, and `next` while more remain: the `offset` of the
following page.

## In a workspace

An assistant keeps its list of servers at the workspace's root, where Kirana
has no configuration. Started there, the server reads the project below it: the
app whose [`ui.workspace`](/docs/tooling/components#in-a-monorepo) names the
package the components install into, else the only folder that has a
`kirana.config`. The root needs `kirana-style` alone: `@kirana-style/registry` is
taken from the app that lists it when the root does not have it.

`list_registries` names the folder it read, as `project`.

The add command is then written for the root, where the assistant runs it:

```console
$ cd apps/web && pnpm exec kirana-style ui add button
```

Where the project or the workspace's root lists Vite+, the command is Vite+'s:

```console
$ vp -C apps/web exec kirana-style ui add button
```

When several apps name a package, or several folders have a `kirana.config` and
no app names one, the server cannot choose. Every tool then answers with their
names: start the server in one of them.
