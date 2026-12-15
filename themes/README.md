# Themes

A theme is one `.css` file. RiftCord reads the file, and Discord draws with
your rules on top of its own.

## Where a theme goes

Themes live in the RiftCord data folder, not in this repository:

| System | Folder |
| --- | --- |
| Windows | `%APPDATA%\RiftCord\themes` |
| macOS | `~/Library/Application Support/RiftCord/themes` |
| Linux | `~/.config/RiftCord/themes` |

`RiftCordInstaller path` prints the data folder if you forget.

The `themes` switch in the RiftCord window must be on. Every `.css` file in the
folder is loaded, in name order, so `10-base.css` comes before `20-extra.css`.
The folder is read again every 1.5 seconds: save a file, look at Discord, and
the change is there. No restart.

## Add a theme

1. Copy `themes/starter.css` from this repository into your themes folder.
2. Give it your own name, such as `myTheme.css`.
3. Edit the variables at the top. That is usually enough.
4. Save. Discord changes at once.

Start with the variables. A rule that targets a Discord class name breaks when
Discord renames that class; a variable usually keeps working.

## Test a theme

1. Open Discord with the theme on.
2. Look at the four places most themes get wrong: the server list, the channel
   list, a long message with an image, and the profile popout.
3. Switch Discord between dark and light. A theme that only sets colours on
   `:root` wins in both, which is usually what you want.
4. Turn the theme off in the RiftCord window. The client must look normal
   again. If it does not, your CSS went beyond colour variables, and that is
   worth knowing before you share it.
5. Say in your theme file which Discord version you looked at, so the next
   person knows what to expect.

## Sharing a theme, and other people's themes

A theme is someone's work, and it is under their copyright even when it is free.
You may use a theme you installed for yourself. To put someone else's theme in
this repository, or in a pack you share, ask the author first and keep their
name in the file. `docs/THEMES.md` has a short message you can copy for that.
