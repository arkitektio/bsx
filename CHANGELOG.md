# [7.11.0](https://github.com/arkitektio/bsx/compare/v7.10.0...v7.11.0) (2027-01-01)


### Features

* a component says which callbacks run while an earlier run goes on ([1d6d528](https://github.com/arkitektio/bsx/commit/1d6d528baaa44391489503b86f4a8cc7fbcc1380))

# [7.10.0](https://github.com/arkitektio/bsx/compare/v7.9.0...v7.10.0) (2026-12-25)


### Features

* a pin names the arguments of an agent's action ([130720e](https://github.com/arkitektio/bsx/commit/130720eaa499eb6f98f4c4935d333ac2a9de3c61))

# [7.9.0](https://github.com/arkitektio/bsx/compare/v7.8.0...v7.9.0) (2026-12-25)


### Features

* a local declares no effects ([d599fb2](https://github.com/arkitektio/bsx/commit/d599fb20b3fe27bcf2454b99b38e4ed1f96d34d7))
* forms have no port effects and no port groups ([c0355a0](https://github.com/arkitektio/bsx/commit/c0355a079eeccdd4524ab4b10367c13b71a02a3d))

# [7.8.0](https://github.com/arkitektio/bsx/compare/v7.7.0...v7.8.0) (2026-12-18)


### Features

* a pin names its agent's actions, states and locks too (withName); the pins keep them ([158e1dd](https://github.com/arkitektio/bsx/commit/158e1dd8a024933d9cbe11c6884ec23d79f5267b))

# [7.7.0](https://github.com/arkitektio/bsx/compare/v7.6.0...v7.7.0) (2026-12-17)


### Features

* a pin names its agent's slots as the implementation does (withSlotName); the pins keep them ([919f0cb](https://github.com/arkitektio/bsx/commit/919f0cb689a395f09c0f920746d0b1a154608a37))
* Frame, a frame asset run in a sandboxed iframe (base catalog minor 10) ([54d399f](https://github.com/arkitektio/bsx/commit/54d399fd3dba4c1394999858b53b3103ad61c721))

# [7.6.0](https://github.com/arkitektio/bsx/compare/v7.5.0...v7.6.0) (2026-12-17)


### Features

* Anchor, a named point of a scene for the room to draw a thing at (base catalog minor 9) ([bbe13ff](https://github.com/arkitektio/bsx/commit/bbe13ff1bb9bba541ec632b1dbc8fd4e15ba4306))

# [7.5.0](https://github.com/arkitektio/bsx/compare/v7.4.1...v7.5.0) (2026-12-16)


### Features

* Printable, a part to make in a scene, and CAD assets (base catalog minor 8) ([fb5fb52](https://github.com/arkitektio/bsx/commit/fb5fb52b2b3e2c3e090921b9ae3c28313e6d6144))

## [7.4.1](https://github.com/arkitektio/bsx/compare/v7.4.0...v7.4.1) (2026-12-12)


### Bug Fixes

* an open (*) structure port takes a structure of any identifier ([dc7681b](https://github.com/arkitektio/bsx/commit/dc7681b323f6f4e675e29c6ae20648593eac0dc9))

# [7.4.0](https://github.com/arkitektio/bsx/compare/v7.3.0...v7.4.0) (2026-12-11)


### Features

* DependencyAction host slot; open (*) structure ports display by the value's identifier ([bc8d38b](https://github.com/arkitektio/bsx/commit/bc8d38bb5fc08172f3393f9c57b76acc65fd1025))
* logo tints and soft pens (blok language minor 12) ([681b6b1](https://github.com/arkitektio/bsx/commit/681b6b1735a2ea6bf989e9f2d6a681fe97932586))

# [7.3.0](https://github.com/arkitektio/bsx/compare/v7.2.0...v7.3.0) (2026-12-03)


### Features

* blok language minor 11: local effects, debounce/throttle, HTML events ([46fc749](https://github.com/arkitektio/bsx/commit/46fc749e5c72cc51867844b35707b5084870a023))
* components keep their own view state for the host (BlokRenderer viewState) ([1c8e644](https://github.com/arkitektio/bsx/commit/1c8e64461452570c7feddd2ef6eee04a47f91748))

# [7.2.0](https://github.com/arkitektio/bsx/compare/v7.1.0...v7.2.0) (2026-12-01)


### Bug Fixes

* a named call's record is bound with its arguments, none when it has none ([ea696fe](https://github.com/arkitektio/bsx/commit/ea696fe427541b73b541c978c16b8cecac171f72))


### Features

* infix arithmetic, <let>, val.ref, and queries that wait and read again (blok language minor 10) ([0373b08](https://github.com/arkitektio/bsx/commit/0373b08af911e872af75e763a4e2e1d4ad004493))

# [7.1.0](https://github.com/arkitektio/bsx/compare/v7.0.1...v7.1.0) (2026-12-01)


### Features

* the orkestrator catalog snapshot has TableStat ([72f30a2](https://github.com/arkitektio/bsx/commit/72f30a25afcbd34c48d7aa2d70c9c3c77c0042c5))

## [7.0.1](https://github.com/arkitektio/bsx/compare/v7.0.0...v7.0.1) (2026-11-25)


### Bug Fixes

* **spec:** the Orkestrator's catalog snapshot is the one the spec holds ([5cf460a](https://github.com/arkitektio/bsx/commit/5cf460a295b1cad76867705d0404a9035ff1cd86))

# [7.0.0](https://github.com/arkitektio/bsx/compare/v6.9.0...v7.0.0) (2026-11-24)


* feat(bsx)!: catalog props are typed by ports ([092d6c0](https://github.com/arkitektio/bsx/commit/092d6c09b5eb4e44be1cd796419e8910a3d7f8b7))


### BREAKING CHANGES

* catalog JSON props carry `port` instead of `kind`,
`values` and `event`; SpecProp, BlokEventField and bindKinds change shape;
PortKind gains CALLBACK, ASSET and BINDING.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

# [6.9.0](https://github.com/arkitektio/bsx/compare/v6.8.0...v6.9.0) (2026-11-24)


### Features

* **bsx:** a blok's own logo, <logo> ([c7bf191](https://github.com/arkitektio/bsx/commit/c7bf1917be2ac5773346e60f3d05cc74beffc9db))

# [6.8.0](https://github.com/arkitektio/bsx/compare/v6.7.0...v6.8.0) (2026-11-21)


### Features

* **bsx:** a custom blok reads its bound agents as agents.<key> ([5beab6a](https://github.com/arkitektio/bsx/commit/5beab6a9f004f349cdb0d8581dd2e3f78a849202))

# [6.7.0](https://github.com/arkitektio/bsx/compare/v6.6.2...v6.7.0) (2026-11-20)


### Features

* **blok:** an agent blok declares the dependencies of its own actions ([ed6986d](https://github.com/arkitektio/bsx/commit/ed6986d68d0dc17af9f22f6f9abd8da88fa10c8f))

## [6.6.2](https://github.com/arkitektio/bsx/compare/v6.6.1...v6.6.2) (2026-11-18)


### Bug Fixes

* **blok:** Enter in a blok's field does not submit the form it is drawn in ([814d5ed](https://github.com/arkitektio/bsx/commit/814d5edec6ddce52b290526f34901f214a3a0139))

## [6.6.1](https://github.com/arkitektio/bsx/compare/v6.6.0...v6.6.1) (2026-11-18)


### Bug Fixes

* **ui:** a button drawn inside a form does not submit it ([c8bfd0a](https://github.com/arkitektio/bsx/commit/c8bfd0acd4c47aff90e74ab186f70747685994a5))

# [6.6.0](https://github.com/arkitektio/bsx/compare/v6.5.0...v6.6.0) (2026-11-18)


### Bug Fixes

* **ports:** the blok widget is in every union a port's widget is read from ([661217f](https://github.com/arkitektio/bsx/commit/661217f0d46227f319bb4b31119746658535417f))
* **scene:** a model's selection box stays on the model inside a placed space ([7e6a201](https://github.com/arkitektio/bsx/commit/7e6a2012956a8332ffa83bcff6719fa9c9f8a526))


### Features

* **ports:** long names are cut with their whole text at hand, and candidates are grouped ([32c80e6](https://github.com/arkitektio/bsx/commit/32c80e6970bd454dff8e8613da8cc2e48d1e037d))

# [6.5.0](https://github.com/arkitektio/bsx/compare/v6.4.0...v6.5.0) (2026-11-18)


### Features

* **ports:** a port's widget can be a blok ([a94f7f8](https://github.com/arkitektio/bsx/commit/a94f7f8099f2e857f9bc3d786cc8f2769f3c1ca3))

# [6.4.0](https://github.com/arkitektio/bsx/compare/v6.3.0...v6.4.0) (2026-11-17)


### Features

* **foreach:** index names each item's position ([b751def](https://github.com/arkitektio/bsx/commit/b751def9e1f5abaeb40c9b015df41f4404d3e1f8))

# [6.3.0](https://github.com/arkitektio/bsx/compare/v6.2.1...v6.3.0) (2026-11-17)


### Features

* **references:** a structure reads as its reference, object and __identifier ([7ddd73b](https://github.com/arkitektio/bsx/commit/7ddd73b9c07456ee0f5ffca9129e687af6a72062))

## [6.2.1](https://github.com/arkitektio/bsx/compare/v6.2.0...v6.2.1) (2026-11-16)


### Bug Fixes

* an argument a blok places is sent while a closed overlay holds its field ([520a121](https://github.com/arkitektio/bsx/commit/520a1212f39f9df39c3c0ac440c5739f677a18ef))

# [6.2.0](https://github.com/arkitektio/bsx/compare/v6.1.0...v6.2.0) (2026-11-16)


### Features

* a blok with chrome="none" shows no view controls on its scenes ([9c1d102](https://github.com/arkitektio/bsx/commit/9c1d102bb16d97cb92ea4685b623938703b4233d))

# [6.1.0](https://github.com/arkitektio/bsx/compare/v6.0.0...v6.1.0) (2026-11-16)


### Features

* a scene blok fills its box with no frame, and its view controls can be turned off ([4bfb58b](https://github.com/arkitektio/bsx/commit/4bfb58b90f4ebe24396b65bcaa7efd995a1faf7d))

# [6.0.0](https://github.com/arkitektio/bsx/compare/v5.0.0...v6.0.0) (2026-11-16)


* feat!: every blok is one self-contained <Blok kind context> ([11f993d](https://github.com/arkitektio/bsx/commit/11f993dcd04e2ef9cce86fd2bd0c2d89565012e1))


### BREAKING CHANGES

* the Html/AgentLogo/ActionLogo roots, the declaration inputs beside the tree
and the HTML context are gone; BlokComponentContext is 'panel' | 'scene' | 'logo'.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

# [5.0.0](https://github.com/arkitektio/bsx/compare/v4.3.0...v5.0.0) (2026-11-15)


* feat!: one base catalog with families, app catalogs, and text as a child ([856bf56](https://github.com/arkitektio/bsx/commit/856bf56343492baf36898edb0cda7c2fee28368e))


### BREAKING CHANGES

* `globalCatalogs`, `registerBlokModules`, `blokModuleSpec`,
`moduleComponentsOf`, `moduleShadowsOf`, `STANDARD_CATALOGS`,
`standardCatalog(s)` and `BlokView.shadows` are gone (`baseFamilies`,
`setAppBlokCatalog`, `blokCatalogSpec`, `ownComponentsOf`). A family
contract has no version, and its components' `origin` is `base@3`.
`blokView` takes the catalog a blok is written for. `parseBsx` stores text as
`#text` children instead of a text prop, and no longer refuses text by
catalog (`bsx.text_*`). `BlokCheckScope.catalogs`/`module` are `target`. A
module can no longer draw over a base component.

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>

# [4.3.0](https://github.com/arkitektio/bsx/compare/v4.2.0...v4.3.0) (2026-11-15)


### Features

* **run:** host parts a blok places, task commands, and what a blok may do ([f346b1f](https://github.com/arkitektio/bsx/commit/f346b1f62753b9a21999420647aa5819aac19797))

# [4.2.0](https://github.com/arkitektio/bsx/compare/v4.1.0...v4.2.0) (2026-11-14)


### Features

* **ports:** the dependency picker: one line per dependency, folded while it resolves by itself ([b19c9f6](https://github.com/arkitektio/bsx/commit/b19c9f6ba3ba807fb3d10712e9cd94e9b27a202f))

# [4.1.0](https://github.com/arkitektio/bsx/compare/v4.0.1...v4.1.0) (2026-11-13)


### Features

* **run:** an action's assign bloks: <args /> and assign.start() ([5025bee](https://github.com/arkitektio/bsx/commit/5025bee6b97af6619e2e993e15b2de60e2afb4b0))

## [4.0.1](https://github.com/arkitektio/bsx/compare/v4.0.0...v4.0.1) (2026-11-13)


### Bug Fixes

* **scene:** a Space shown on its own opens its scene before its notice ([4f818d9](https://github.com/arkitektio/bsx/commit/4f818d96859c8d63e6d333ee0a9a94fa05ebaf30))

# [4.0.0](https://github.com/arkitektio/bsx/compare/v3.0.0...v4.0.0) (2026-11-13)


* feat(scene)!: an action's Space places its run's dependencies in a shared room ([6bc3cc3](https://github.com/arkitektio/bsx/commit/6bc3cc3207fdd1d97cdc8e80888a9a500234d680))


### BREAKING CHANGES

* `<Overlay>` and `<Anchor>` and the OVERLAY context are gone, and
`resolveAnchors` with them. `BlokSpaceHost` is now `{useRoom(room), renderAgent(agentId,
blok)}` (a room is `{poseOf, save?, reset?}`) instead of `{placementOf}`.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

# [3.0.0](https://github.com/arkitektio/bsx/compare/v2.3.0...v3.0.0) (2026-11-05)


* feat(ports)!: drop ActionDescription and the handlebars peer ([9c0026a](https://github.com/arkitektio/bsx/commit/9c0026a027359b22f466bf32036c29eefab5adcc))


### BREAKING CHANGES

* @arkitektio/bsx/ports no longer exports
ActionDescription, FormActionDescription or useActionDescription, and
handlebars is no longer an (optional) peer. Render the description
string directly.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

# [2.3.0](https://github.com/arkitektio/bsx/compare/v2.2.1...v2.3.0) (2026-11-01)


### Features

* BlokComponentHost draws a component's tree ([539fb22](https://github.com/arkitektio/bsx/commit/539fb22947bde240c2dd78e92d7e832bc11f56f7))
* the port engine, in @arkitektio/bsx/ports ([ec62a0e](https://github.com/arkitektio/bsx/commit/ec62a0e366e2d8032894f222483a584da2b832c9))

## [2.2.1](https://github.com/arkitektio/bsx/compare/v2.2.0...v2.2.1) (2026-10-31)


### Bug Fixes

* a foreach inside a foreach reads its items' fields ([eab430a](https://github.com/arkitektio/bsx/commit/eab430a55871f75e03b4dbdef2afeab1aafeaae3))

# [2.2.0](https://github.com/arkitektio/bsx/compare/v2.1.0...v2.2.0) (2026-10-30)


### Features

* the classic math functions ([01efd75](https://github.com/arkitektio/bsx/commit/01efd75c549738ed06d3af3d41878b2fd888f40c))

# [2.1.0](https://github.com/arkitektio/bsx/compare/v2.0.0...v2.1.0) (2026-10-30)


### Features

* **vscode:** complete against a blok's own scope; arkitekt.server.connect ([31dc47a](https://github.com/arkitektio/bsx/commit/31dc47a25f8341eb9739faff3abcd3cdb1ec97d3))

# [2.0.0](https://github.com/arkitektio/bsx/compare/v1.0.1...v2.0.0) (2026-10-28)


* feat!: catalogs are contracts, apps implement them ([7746bd4](https://github.com/arkitektio/bsx/commit/7746bd4d34cfc294c4a8eae435b8170f96a0b194))


### BREAKING CHANGES

* @arkitektio/bsx/web no longer exports the component
sets (composeBlokCatalog, shadcnComposableComponents, logoBlokComponents,
RawInspector, the bloks barrel). Import the renders from
@arkitektio/bsx/shadcn and @arkitektio/bsx/scene and compose them with
declareBlokUi.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

## [1.0.1](https://github.com/arkitektio/bsx/compare/v1.0.0...v1.0.1) (2026-10-28)


### Bug Fixes

* **release:** publish with Node 24's npm 11 so trusted publishing (OIDC) applies ([2a5c112](https://github.com/arkitektio/bsx/commit/2a5c11283a875e1626eaa0e13bc6f652f0b51d4b))

# 1.0.0 (2026-10-28)


### Features

* @arkitektio/bsx, the BSX language, blok runtime and React renderer ([948a434](https://github.com/arkitektio/bsx/commit/948a434ad0c52265021a2bc0edbfaf1825132d4b))
