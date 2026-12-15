# Themes: import, fix, share

This page is about other people's themes, and about a theme that stopped
working. For the basics, see [themes/README.md](../themes/README.md).

## 1. Import a theme you already have

### From a plain `.css` file

Copy it into the themes folder and rename it so you know where it came from:

```
%APPDATA%\RiftCord\themes\discord-recolor.css
```

That is the whole import. RiftCord loads every `.css` file in that folder.

### From BetterDiscord (`.theme.css`)

A BetterDiscord theme starts with a comment block:

```css
/**
 * @name Midnight
 * @author someone
 * @version 2.1.0
 * @description A dark theme.
 * @source https://example.com/midnight
 */
```

The block is a comment, so Discord ignores it and so does RiftCord. Copy the
file in as it is; the block stays at the top of the file as credit, which is
what you want when the theme is not yours. Do not delete the `@author` line.

### From Vencord

Vencord themes are plain `.css` files too. Copy the file into the RiftCord
themes folder. Keep the file name, so it is easy to compare later.

### From a theme that ships several files

Some themes ship a folder: a main `.css` file, images, and a `theme.css` that
imports the rest. RiftCord loads each `.css` file on its own, and a relative
`@import` will not find its file, because the CSS runs inside Discord's page and
not next to the file on disk. Two ways forward:

* **Paste it together.** Put the main file and every imported part into one
  file, in the order the imports used. This always works.
* **Use a full URL.** `@import url("https://example.com/part.css");` is fetched
  by the page, so it works only when the host allows it and Discord's content
  policy lets it through. HTTP instead of HTTPS, or a missing header, and the
  rule is dropped with no message.

A local `@import` resolver is on the plan, in `docs/PLAN.md` section 6. Until it
lands, one file per theme is the rule.

## 2. Keep a theme honest

* **Keep the credit block.** `@name`, `@author`, `@version` and `@source` are
  the author's marks. If you change a theme for yourself, add one line under
  the block:

  ```css
  /* Local edit by <you>: darker sidebar, 2026-12-15. */
  ```

* **Do not rename the file to hide where it came from.** A file called
  `midnight-by-someone.css` is clearer than `theme1.css`.
* **Say which Discord version you checked.** One comment line is enough.

## 3. Fix a theme after a Discord update

Discord renames its class names between releases. Colour variables change much
less often. When a theme breaks:

1. Note what is wrong: a panel with the old colour, missing rounded corners, a
   text colour that is now unreadable.
2. Turn on Discord's DevTools. The `enableDevtools` feature in RiftCord does
   this on the Stable build.
3. Right-click the wrong-looking element and choose Inspect.
4. Read the class name in the Elements panel. A Discord class looks like
   `messageContent_abc123`. The part before the underscore stays stable; the
   part after it changes with every build.
5. In the theme, replace the full class with a prefix match:

   ```css
   /* Was: .messageContent_abc123 { } */
   [class*="messageContent_"] { }
   ```

6. Save and look again. The theme reloads on its own.
7. Check the four usual places: server list, channel list, a message with an
   image, and a profile popout.

Rules of thumb:

* Prefer a variable over a class. `--background-secondary` survives an update;
  a class name does not.
* Prefer `[class*="name_"]` over an exact class.
* Keep a theme to colour, spacing and fonts. A theme that moves or hides
  controls breaks more often, and can make Discord hard to use.

## 4. Ask a theme author for permission

Use this message. Fill in the brackets, keep it short, and send it where the
author actually is: their GitHub issue page, their theme thread, or a message in
the community server where the theme is posted.

```
Hi <author>,

I am building RiftCord, an open-source Discord client mod (GPL-3.0-or-later):
<repository link>

I would like to include a port of your theme "<theme name>" (<link>) in our
examples folder, so people can see a theme that already works. I would keep
your name and the original link at the top of the file, and I would note any
change I made.

May I include it? If you would rather not, that is fine - I will link to your
page instead of copying the file.

Thank you,
<your name>
```

Good practice:

* Ask before copying, not after.
* Say exactly what you will change.
* Offer the link-only option, so a "no" is easy.
* If the author says yes, keep their credit block and add `Ported by RiftCord,
  with permission from <author>, <date>.`
* If the author does not answer, link to the theme. Do not copy it.
* A theme with no licence line anywhere is not free to copy. Ask.

## 5. Where themes live in this repository

| Path | What it is |
| --- | --- |
| `themes/starter.css` | Our own commented starter theme |
| `themes/README.md` | How the folder works |
| `docs/THEMES.md` | This page |

A theme that is not ours does not go in this repository unless the author said
yes.
