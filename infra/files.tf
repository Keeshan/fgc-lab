# What is published. Your notes are not: the address is public.
locals {
  app = "${path.module}/../app"
  # Matchup notes, results, your settings and what couldn't be placed.
  private = "^js/packs/[^/]+/(matchups/|settings\\.js$|unplaced\\.js$)"
  files = toset([for f in setunion(["index.html"], fileset(local.app, "css/**"), fileset(local.app, "js/**/*.js")) :
  f if f != "js/packs/files.js" && !can(regex(local.private, f))])
  listing = "PackFiles.load([\n${join(",\n", [for f in sort(local.files) : jsonencode(trimprefix(f, "js/packs/")) if startswith(f, "js/packs/")])}\n]);\n"
  # A game's settings are yours too, so they are cut from game.js. They are its last entry.
  games = { for f in local.files : f => replace(file("${local.app}/${f}"), "/(?s),\r?\n\"settings\":\\{.*\\}\r?\n\\}\\);/", "\n});") if can(regex("^js/packs/[^/]+/game\\.js$", f)) }
  types   = { html = "text/html", css = "text/css", js = "text/javascript" }
}
