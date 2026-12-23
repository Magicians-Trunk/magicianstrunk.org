# magicianstrunk.org

The website of The Magicians Trunk. It shows the docs of the packages that The Trunk shares with its public projects. Each package has a public repository of its own.

* [@magicians/config](https://magicianstrunk.org/config) - The shared build, lint, format and test setup of The Trunk's TypeScript projects.
* [@magicians/ui](https://magicianstrunk.org/ui) - A Nuxt layer with The Trunk's shared look and components.
* [@magicians/docs-site](https://magicianstrunk.org/docs-site) - A Nuxt layer that makes a docs site from compiled Markdown. This site uses it.
* [@magicians/command-line](https://magicianstrunk.org/command-line) - The shared help, exit codes, errors and questions for command lines on citty.
* [@magicians/filesystem](https://magicianstrunk.org/filesystem) - One file layer, in node's forms, over the disk, memory and a browser's own file systems.
* [@magicians/git-repository](https://magicianstrunk.org/git-repository) - Opens the git repository that a folder is in, for isomorphic-git, and reads it as git does.
* [@magicians/test-utils](https://magicianstrunk.org/test-utils) - The shared test tooling: the host guard, disks and git repositories in memory, and a command that lists the packages a change affects.

It also shows The Trunk's two development practices, each as a page of its own.

* [Developing in Private](https://magicianstrunk.org/DEVELOPING-IN-PRIVATE) - How the work goes in a private repository.
* [Developing in Public](https://magicianstrunk.org/DEVELOPING-IN-PUBLIC) - How the work goes in a public repository.

## Build the Site

In its own repository, `vp run build` builds the site into `.output/public`. First it clones each package above at the tag of the version that the site installs, such as `config-v0.1.0`. It checks that the tag's commit is the one that npm's provenance names for that version, and stops when it is not. In each clone, it installs the package and writes its reference. In ui's clone, it also builds ui's playground. The npm packages hold neither. Each push to main publishes the site to GitHub Pages, through the workflow `.github/workflows/pages.yml`.
