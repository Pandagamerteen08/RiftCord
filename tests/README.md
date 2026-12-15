# Tests

```sh
node --test tests/
```

`plugins.test.js` checks every folder in `plugins/` without starting Discord:

* the file loads, and it has `name`, `displayName`, `description`, `authors`
  and `start`;
* the settings id is the folder name with a lower-case first letter, except the
  names in [../docs/NAMES.md](../docs/NAMES.md);
* no two plugins share an id;
* the file is plain CommonJS: `"use strict"`, no `import`, no `export`, no JSX;
* the file is not a network client, unless its id is on the list below;
* `docs/NAMES.md` lists exactly the folders that exist.

The test only looks at the shape of a plugin. It cannot tell you that a plugin
works: that needs Discord.

## What the regex checks do and do not catch

The CommonJS check removes comments, strings and template bodies, then looks for
`import`, `export` and tag-like code. A cleverly written plugin hides from it,
and a comparison such as `a < b` does not trip it. It catches the usual mistake,
not every mistake.

## The network list

`NETWORK_ALLOWED` in `plugins.test.js` names the plugins that may call `fetch`
or `XMLHttpRequest`, and why. Being on that list means the network use was
written on purpose. It is not a claim that the plugin is safe.

| Plugin | What it talks to |
| --- | --- |
| addAttachments | the upload URL Discord hands out |
| clearURLs | the ClearURLs rule list, once |
| clientTheme | Discord's own stylesheet |
| copyFileContents | an attachment on Discord's CDN |
| dearrow | the DeArrow service |
| decor | the Decor avatar service |
| gifProviderSwitcher | Tenor and Giphy |
| musicRichPresence | Last.fm or ListenBrainz, with the user's key |
| openInApp | a short link, HEAD only |
| reactErrorDecoder | React's error page |
| reviewDB | the ReviewDB service, read-only |
| translate | the translation endpoint |
| usrbg | the USRBG banner list |
| xsOverlay | an avatar image, to send to XSOverlay |

A new plugin that needs the network has to add one line to that list, with a
reason, and one row to this table. If a plugin stops using the network, remove
the line: a second test fails on a stale entry.
