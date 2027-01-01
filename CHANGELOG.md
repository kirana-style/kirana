# Changelog

## [0.4.13](https://github.com/kirana-style/kirana/compare/v0.4.12...v0.4.13) (2027-01-01)


### Features

* ui add stops at an item built for a later kirana ([#656](https://github.com/kirana-style/kirana/issues/656)) ([3c619a4](https://github.com/kirana-style/kirana/commit/3c619a4ea71ee5ca78043da6bbbb19f17bcb8399))


### Bug fixes

* a value or condition that would end its rule is refused ([#659](https://github.com/kirana-style/kirana/issues/659)) ([2740241](https://github.com/kirana-style/kirana/commit/274024192443e61fff7bea546857c5e2e9214c25))
* css strings, comments and line breaks are read as css reads them ([#658](https://github.com/kirana-style/kirana/issues/658)) ([f5ca672](https://github.com/kirana-style/kirana/commit/f5ca6720b6a63e4469a412f493e648c91804c5f7))
* refuse !important in custom properties and tokens ([#660](https://github.com/kirana-style/kirana/issues/660)) ([ec6f8b3](https://github.com/kirana-style/kirana/commit/ec6f8b342812f0b918e2cddc992fab2f6f0cd81d))
* ui add installs kirana's packages at the project's release ([#657](https://github.com/kirana-style/kirana/issues/657)) ([464dccc](https://github.com/kirana-style/kirana/commit/464dccc4b8c4be92e9b5a81d75c2ba61cfbbd485))


### Documentation

* take the benchmarks of kirana 0.4.12 from kirana-lab ([#648](https://github.com/kirana-style/kirana/issues/648)) ([68d43c0](https://github.com/kirana-style/kirana/commit/68d43c0af52c7b627e2f70dd4de64b27fdfa8a05))
* take the benchmarks of kirana 0.4.12 from kirana-lab ([#654](https://github.com/kirana-style/kirana/issues/654)) ([2cd7861](https://github.com/kirana-style/kirana/commit/2cd7861e46871368685185eb6e6381f3ada4b29b))

## [0.4.12](https://github.com/kirana-style/kirana/compare/v0.4.11...v0.4.12) (2026-12-27)


### Features

* `ui build --share` writes once what a registry item's bases share ([#637](https://github.com/kirana-style/kirana/pull/637)) ([caa8013](https://github.com/kirana-style/kirana/commit/caa8013bc607acc0c8ffd246f7f5cae67235ed66))
* a scale's bracketed values go through its function ([#636](https://github.com/kirana-style/kirana/pull/636)) ([1b57ced](https://github.com/kirana-style/kirana/commit/1b57ceddfc463dee26ccb3fb8caf00135041a443))
* a token group's tokens can read each other ([#638](https://github.com/kirana-style/kirana/pull/638)) ([d3c3624](https://github.com/kirana-style/kirana/commit/d3c3624095e62afd610e409fb3422ed6b2905bf2))
* ui add names the installed items it updates ([#645](https://github.com/kirana-style/kirana/pull/645)) ([0ed024c](https://github.com/kirana-style/kirana/commit/0ed024ced124d8eaa48e3303cea3095d91d3c096))
* ui init gives tailwind's utilities the design's scales ([#639](https://github.com/kirana-style/kirana/pull/639)) ([a4bd041](https://github.com/kirana-style/kirana/commit/a4bd04114df901366c265767567535d82233fd08))
* ui init installs the design's icon library, and `design.iconPackages` sets its version range ([#634](https://github.com/kirana-style/kirana/pull/634)) ([f86cac4](https://github.com/kirana-style/kirana/commit/f86cac4702e0325f0789cf146a5f48520cbac0f9))
* ui reads a newer registry, leaving out fields it does not know ([#641](https://github.com/kirana-style/kirana/pull/641)) ([f6debc3](https://github.com/kirana-style/kirana/commit/f6debc3ac8047024c5722b9354a030c6c6b064ce))


### Bug fixes

* a theme keeps its value inside a light or dark section ([#630](https://github.com/kirana-style/kirana/pull/630)) ([a0089c1](https://github.com/kirana-style/kirana/commit/a0089c1653a2c3ac7eb3dc2ff2f2851e2fff104e))
* a theme with no overrides writes no class and no rule ([#635](https://github.com/kirana-style/kirana/pull/635)) ([2d56caa](https://github.com/kirana-style/kirana/commit/2d56caa261e42082857ebc8b46105314d66090b9))
* ui add formats the files it writes into a workspace's package ([#644](https://github.com/kirana-style/kirana/pull/644)) ([c9b660c](https://github.com/kirana-style/kirana/commit/c9b660c6b02ee3f9711d2f8de165efed82a6bdf2))
* ui build adds no dependency on another registry's icon placeholder ([#627](https://github.com/kirana-style/kirana/pull/627)) ([09d6999](https://github.com/kirana-style/kirana/commit/09d6999165e7ca7f0ef6ab9f2d11f060124bfdc8))
* ui build writes a workspace range as a published version ([#629](https://github.com/kirana-style/kirana/pull/629)) ([360dc87](https://github.com/kirana-style/kirana/commit/360dc873ca0304d0c2580ab941804d698ae4b6a8))
* ui imports a design's font in a next.js app ([#625](https://github.com/kirana-style/kirana/pull/625)) ([514d8d9](https://github.com/kirana-style/kirana/commit/514d8d9084fa2a9c649e772c369a88318be2c382))
* ui mcp at a workspace's root takes the app's registry package ([#626](https://github.com/kirana-style/kirana/pull/626)) ([ed260ca](https://github.com/kirana-style/kirana/commit/ed260ca8b6436100e1a7e3b47270720c22a8063d))
* ui outdated and update at a workspace's root use the app's package ([#640](https://github.com/kirana-style/kirana/pull/640)) ([8bf36b6](https://github.com/kirana-style/kirana/commit/8bf36b66d45920dd334ab71434dc1765bce326d2))
* ui outdated at a workspace's root reads the project below ([#631](https://github.com/kirana-style/kirana/pull/631)) ([25974ce](https://github.com/kirana-style/kirana/commit/25974ce2fd82d5c90647989472ac058db3326bf8))


### Performance

* a build and a changed module compile with less work ([#633](https://github.com/kirana-style/kirana/pull/633)) ([e8249d2](https://github.com/kirana-style/kirana/commit/e8249d2162b2d0887f39fc2445a54786cc5929d0))


### Dependencies

* primitives 0.4.10, radix 1.10.1, reka 2.13.1, the week's updates ([#643](https://github.com/kirana-style/kirana/pull/643)) ([521a8f9](https://github.com/kirana-style/kirana/commit/521a8f97ebeb8f17e0b1383708091936fd8c60ed))

## [0.4.11](https://github.com/kirana-style/kirana/compare/v0.4.10...v0.4.11) (2026-12-26)


### Features

* a page can wait for the dev server's styles ([#610](https://github.com/kirana-style/kirana/pull/610)) ([ceebb98](https://github.com/kirana-style/kirana/commit/ceebb9884b7d26fcd2b1a57bfade028d9ab48979))
* a registry item can give a project a file of its own ([#614](https://github.com/kirana-style/kirana/pull/614)) ([b03b4ad](https://github.com/kirana-style/kirana/commit/b03b4ad286deb1c5f9470c68631d7b8de0ed0f42))
* a registry's default base can be a list, the first that runs ([#608](https://github.com/kirana-style/kirana/pull/608)) ([2151a48](https://github.com/kirana-style/kirana/commit/2151a48d68dbf507663c99539d37ccec0f5382e7))
* check notes where a component's conditional entry stays ([#611](https://github.com/kirana-style/kirana/pull/611)) ([4918f68](https://github.com/kirana-style/kirana/commit/4918f6886a2d097226ff230b15c30d245877180d))
* defineTokens gives tokens values by a condition on the root ([#613](https://github.com/kirana-style/kirana/pull/613)) ([e0fba71](https://github.com/kirana-style/kirana/commit/e0fba71e97350c7ef11fdb3a3f248361ee2c41a9))
* every diagnostic carries its page's address and its tag ([#598](https://github.com/kirana-style/kirana/pull/598)) ([09845d3](https://github.com/kirana-style/kirana/commit/09845d321f93859b6b9aa29b6bdb0c45e5ab6fd1))
* init --rtl installs the direction provider around the app ([#615](https://github.com/kirana-style/kirana/pull/615)) ([f531cf6](https://github.com/kirana-style/kirana/commit/f531cf63ac92d8c7ad4830040bab08618a741f38))
* init --rtl wraps a react app where a script mounts it ([#621](https://github.com/kirana-style/kirana/pull/621)) ([195f4e3](https://github.com/kirana-style/kirana/commit/195f4e3103977a5c5f50c4222f4e9159bdb66fdc))
* ui add keeps the files a project changed ([#606](https://github.com/kirana-style/kirana/pull/606)) ([74c17a2](https://github.com/kirana-style/kirana/commit/74c17a2b15774eab3ca1f0e6aefaf6f91f559c8b))
* ui build builds on another registry's installed items ([#603](https://github.com/kirana-style/kirana/pull/603)) ([fa942ec](https://github.com/kirana-style/kirana/commit/fa942ecdf2bb99c2666851306c015a00d31dde51))


### Bug fixes

* a function with a non-null assertion in its body folds ([#612](https://github.com/kirana-style/kirana/pull/612)) ([8ed41bd](https://github.com/kirana-style/kirana/commit/8ed41bd9b3e45338954acd375ff139f41bce858d))
* check counts a relation another package of the workspace reads ([#605](https://github.com/kirana-style/kirana/pull/605)) ([bdf3121](https://github.com/kirana-style/kirana/commit/bdf3121583f2a6f6d08e1b363ea955afd7bc6ff9))
* option types take undefined under exactOptionalPropertyTypes ([#619](https://github.com/kirana-style/kirana/pull/619)) ([9bae735](https://github.com/kirana-style/kirana/commit/9bae7357070e8f145ac6773241e597cfad53d667))
* the warning for styles only the server builds says what to import ([#616](https://github.com/kirana-style/kirana/pull/616)) ([7b2dac5](https://github.com/kirana-style/kirana/commit/7b2dac509beae2353624a98445238c2c5c8a50cb))
* themes and nested modes keep a token's when values ([#620](https://github.com/kirana-style/kirana/pull/620)) ([133a5e9](https://github.com/kirana-style/kirana/commit/133a5e94e5b0429cd5f37ef277bf53a09dfa1ce6))
* ui init adds to a SvelteKit project's own server hook ([#609](https://github.com/kirana-style/kirana/pull/609)) ([ed9514a](https://github.com/kirana-style/kirana/commit/ed9514a86447760ee42817f9ae7063269efb4135))
* ui mcp reads a workspace's project and answers for its framework ([#604](https://github.com/kirana-style/kirana/pull/604)) ([829595f](https://github.com/kirana-style/kirana/commit/829595f61246e7ca374e0cb8eba30350a4064e61))


### Documentation

* take the benchmarks of kirana 0.4.10 from kirana-lab ([#600](https://github.com/kirana-style/kirana/pull/600)) ([33c65c1](https://github.com/kirana-style/kirana/commit/33c65c16d5c5629f48afd615ed4b371f95d93d69))
* the design-system skill is its rules and an index too ([#617](https://github.com/kirana-style/kirana/pull/617)) ([881fc0f](https://github.com/kirana-style/kirana/commit/881fc0fdbf22d5ce7e5d62feb0f74e98706291ec))
* the skill is its rules and an index, the detail in references ([#607](https://github.com/kirana-style/kirana/pull/607)) ([60ad9d8](https://github.com/kirana-style/kirana/commit/60ad9d8026d59d7bc964f2d0c9e61e7af48e6cb4))
* the skills and the README follow a project's own file and --rtl ([#618](https://github.com/kirana-style/kirana/pull/618)) ([d80a1b8](https://github.com/kirana-style/kirana/commit/d80a1b82fad71313e640df2b626e86654c6e7de4))


### Dependencies

* primitives 0.4.9, reka 2.13, radix 1.10 and the week's updates ([#622](https://github.com/kirana-style/kirana/pull/622)) ([b232457](https://github.com/kirana-style/kirana/commit/b232457fe95774c82534d32591fa777a42c70ad6))

## [0.4.10](https://github.com/kirana-style/kirana/compare/v0.4.9...v0.4.10) (2026-12-24)


### Features

* a diagnostic links to its page and fades what never applies ([#579](https://github.com/kirana-style/kirana/pull/579)) ([f43454e](https://github.com/kirana-style/kirana/commit/f43454e23e2f5e9ba9cc62f4581ddf63659d0766))
* a function written in a helper folds, reading its parameters ([#587](https://github.com/kirana-style/kirana/pull/587)) ([db7dceb](https://github.com/kirana-style/kirana/commit/db7dcebd14f6307ed046743d6d97ed7af7ded0c0))
* every completion row shows the value it stands for ([#578](https://github.com/kirana-style/kirana/pull/578)) ([55a1e78](https://github.com/kirana-style/kirana/commit/55a1e78d6fffa9c8cd3607cbc8c33b89570cdc1e))
* the editor renames tokens, completes them and moves conditions ([#573](https://github.com/kirana-style/kirana/pull/573)) ([e3da22f](https://github.com/kirana-style/kirana/commit/e3da22ffeb0430420b617083810c0154cc8d8028))
* the vs code extension adds a context menu ([#580](https://github.com/kirana-style/kirana/pull/580)) ([078a2a9](https://github.com/kirana-style/kirana/commit/078a2a9779060a1851d3a164e8736d65fc7d7f0c))


### Bug fixes

* a chunk that names the stylesheet is renamed when it changes ([#593](https://github.com/kirana-style/kirana/pull/593)) ([3b0a52b](https://github.com/kirana-style/kirana/commit/3b0a52bad0315d24438b3f4faed111cec26cf140))
* a recipe takes an undefined or null option as its default ([#586](https://github.com/kirana-style/kirana/pull/586)) ([ca4b78f](https://github.com/kirana-style/kirana/commit/ca4b78f050e539858b988d9cf0951281c32b0d85))
* a svelte script's wrapped type parameters read as reformatted ([#589](https://github.com/kirana-style/kirana/pull/589)) ([ebbefef](https://github.com/kirana-style/kirana/commit/ebbefef1bb0db4b33a630c450807b42988ce3b5a))
* a test run keeps the modules that import the stylesheet ([#566](https://github.com/kirana-style/kirana/pull/566)) ([96cf711](https://github.com/kirana-style/kirana/commit/96cf711aabfdc42d36e9262cc3479e2f186456c5))
* a word a property never takes warns, however far from a keyword ([#574](https://github.com/kirana-style/kirana/pull/574)) ([7247d69](https://github.com/kirana-style/kirana/commit/7247d69f747a2cf16cf7f3b308a30da8f7ae431a))
* check counts the notes in installed components, not lists them ([#575](https://github.com/kirana-style/kirana/pull/575)) ([d3c6f46](https://github.com/kirana-style/kirana/commit/d3c6f461ce11d189226cb7a4e6bb89d63d7246bb))
* sorted exports and other formatter rewrites read as reformatted ([#590](https://github.com/kirana-style/kirana/pull/590)) ([b012eaa](https://github.com/kirana-style/kirana/commit/b012eaa4e7680522f631c10df0eca26550a36515))
* the condition quick fix finds its style past a brace in a string ([#577](https://github.com/kirana-style/kirana/pull/577)) ([7e695b9](https://github.com/kirana-style/kirana/commit/7e695b9b5211cf7d5643fd80f103056cfeb1bfd1))
* the editor offers only what compiles and finds real references ([#569](https://github.com/kirana-style/kirana/pull/569)) ([d0ad831](https://github.com/kirana-style/kirana/commit/d0ad8310f2d5858680d70453c3ea1ce4e397a7bd))
* the editor reads bracketed and aliased tokens and template colours ([#563](https://github.com/kirana-style/kirana/pull/563)) ([f677c16](https://github.com/kirana-style/kirana/commit/f677c1674ff3a013a71a2838f0740b907565dfac))
* ui add imports each hugeicons icon from its own module ([#594](https://github.com/kirana-style/kirana/pull/594)) ([c0869cc](https://github.com/kirana-style/kirana/commit/c0869cc0d7cf1623fd63bda01df486c53822239c))


### Performance

* a build allocates less for conditions and class names ([#564](https://github.com/kirana-style/kirana/pull/564)) ([70dc7ac](https://github.com/kirana-style/kirana/commit/70dc7ac768e5ccc796817f2aab5f96253cb159f3))
* a build spends less on names and conditions ([#561](https://github.com/kirana-style/kirana/pull/561)) ([2f1a6a1](https://github.com/kirana-style/kirana/commit/2f1a6a17db173730420a5b733b4f74e7023d536b))
* a hover looks for its style in the files the document reads ([#581](https://github.com/kirana-style/kirana/pull/581)) ([e8f08a6](https://github.com/kirana-style/kirana/commit/e8f08a6f1f57bac7d29b9d19294c93566915ad17))
* a module's class names are built once ([#562](https://github.com/kirana-style/kirana/pull/562)) ([677d119](https://github.com/kirana-style/kirana/commit/677d1197036e41e42f82ac4ec37d3249f789bf4d))
* a zero length is one atom however it is written ([#568](https://github.com/kirana-style/kirana/pull/568)) ([641697b](https://github.com/kirana-style/kirana/commit/641697ba56ac715deb8fd166a435270dff62449d))
* mimalloc 3.7.3 and fewer reallocations in a stylesheet ([#585](https://github.com/kirana-style/kirana/pull/585)) ([9dd2c25](https://github.com/kirana-style/kirana/commit/9dd2c25cd7c0af80c1844f2091e76dd740363192))
* the command line starts faster ([#565](https://github.com/kirana-style/kirana/pull/565)) ([ffcf33f](https://github.com/kirana-style/kirana/commit/ffcf33fec19fb6411dde8515fbf41786d1eeef1c))
* tokens and names are written without the formatter ([#559](https://github.com/kirana-style/kirana/pull/559)) ([dc2d6af](https://github.com/kirana-style/kirana/commit/dc2d6afedebbe1212c591325d7666bdfd20d9719))


### Documentation

* take the benchmarks of kirana 0.4.9 from kirana-lab ([#557](https://github.com/kirana-style/kirana/pull/557)) ([bda086f](https://github.com/kirana-style/kirana/commit/bda086fa512a0aa64f076b6591139451c9469998))
* which installed files to leave out of coverage and lint ([#576](https://github.com/kirana-style/kirana/pull/576)) ([347ee34](https://github.com/kirana-style/kirana/commit/347ee344b4886290d17311b861f794bd288ce514))


### Dependencies

* bump the minor-and-patch group with 4 updates ([#572](https://github.com/kirana-style/kirana/pull/572)) ([5304140](https://github.com/kirana-style/kirana/commit/5304140c1b2ce359f8189fb3e7b19fbd51b849b2))
* kobalte 2.1.2 states, napi-rs 3.18 and the week's updates ([#584](https://github.com/kirana-style/kirana/pull/584)) ([380e156](https://github.com/kirana-style/kirana/commit/380e15613f930fce7a48f16d9a0d3cec2997eaff))
* oxc 0.164 ([#567](https://github.com/kirana-style/kirana/pull/567)) ([03583f6](https://github.com/kirana-style/kirana/commit/03583f6a818935cacb98faa45f76f31ea044e9a1))
* rolldown 1.6.0 ([#592](https://github.com/kirana-style/kirana/pull/592)) ([bf4a2fd](https://github.com/kirana-style/kirana/commit/bf4a2fd3368249bd08dd75c03991575fa283977b))
* vite+ 1.12.0, with oxlint 1.99, and webpack 5.114.3 ([#588](https://github.com/kirana-style/kirana/pull/588)) ([c21c333](https://github.com/kirana-style/kirana/commit/c21c333a1c74100f38e4afd6a7439b8f966d9b7d))

## [0.4.9](https://github.com/kirana-style/kirana/compare/v0.4.8...v0.4.9) (2026-12-20)


### Features

* a call of Number() with a known value is folded ([#541](https://github.com/kirana-style/kirana/pull/541)) ([c0a879c](https://github.com/kirana-style/kirana/commit/c0a879cd035b54bb5c1dfe14a406fdee2086ec2b))
* a property a browser has released is known before mdn-data ([#550](https://github.com/kirana-style/kirana/pull/550)) ([6784224](https://github.com/kirana-style/kirana/commit/67842243f6c7b2215fdd5b74d188f6e4e666377e))
* states for radix ui, headless ui and five more libraries ([#556](https://github.com/kirana-style/kirana/pull/556)) ([6ec00ab](https://github.com/kirana-style/kirana/commit/6ec00ab04289218cf4bf8497bc97d884fd34aa7c))
* the editor says what converting tailwind classes needs ([#542](https://github.com/kirana-style/kirana/pull/542)) ([729df32](https://github.com/kirana-style/kirana/commit/729df323edcdbc576ff74d22fb774aa58f41c5f2))
* unknown-property says where a newer property is listed ([#548](https://github.com/kirana-style/kirana/pull/548)) ([2bb4913](https://github.com/kirana-style/kirana/commit/2bb491358161c2949d7f4d392c68b6e921723364))


### Bug fixes

* a module that only reads a relation's nearest is compiled ([#545](https://github.com/kirana-style/kirana/pull/545)) ([27d7f11](https://github.com/kirana-style/kirana/commit/27d7f118ad6ce7401e4c87b6eed502c0e6d0d805))
* a runtime token stays when typescript drops its module's import ([#553](https://github.com/kirana-style/kirana/pull/553)) ([cbe6c38](https://github.com/kirana-style/kirana/commit/cbe6c386ab7861e902cd36a423c57f6625eed373))
* the dev stylesheet updates when another vite plugin compiles first ([#554](https://github.com/kirana-style/kirana/pull/554)) ([0ca4221](https://github.com/kirana-style/kirana/commit/0ca4221f884a1ce24a1a5e9e539219ce1caf42e0))
* ui init sets up laravel's starter kits with inertia ([#544](https://github.com/kirana-style/kirana/pull/544)) ([8799023](https://github.com/kirana-style/kirana/commit/87990239f74dfaf903a6f51ab8067bf450e57fde))


### Performance

* a number read as a key is written without float formatting ([#540](https://github.com/kirana-style/kirana/pull/540)) ([3e08d75](https://github.com/kirana-style/kirana/commit/3e08d7558d755820b627c5119a6c1b7ba862dd92))
* a saved module compiles faster ([#546](https://github.com/kirana-style/kirana/pull/546)) ([608e724](https://github.com/kirana-style/kirana/commit/608e724ffebb116327b301b9a498703eeb1fb9b7))
* a session starts without ranking every property ([#551](https://github.com/kirana-style/kirana/pull/551)) ([44cea80](https://github.com/kirana-style/kirana/commit/44cea80e5656b8532e3a46e6aeb9d11c2c3eef5f))
* themes and changed modules compile faster ([#537](https://github.com/kirana-style/kirana/pull/537)) ([7fdfe01](https://github.com/kirana-style/kirana/commit/7fdfe01c9cd16335dfe62efa02c50af79cf90fd5))


### Documentation

* the pages and the site match what the code does ([#547](https://github.com/kirana-style/kirana/pull/547)) ([ebbb715](https://github.com/kirana-style/kirana/commit/ebbb7156469979ad5df74fccc09f5b277b6a1ca1))


### Dependencies

* tsrs 7.1.0, mdn-data 2.39 and the week's updates ([#555](https://github.com/kirana-style/kirana/pull/555)) ([0481456](https://github.com/kirana-style/kirana/commit/04814565d4df1c4aff30b9bb6b77d0891f77dc48))
* vite+ 1.11.1 and the week's updates ([#552](https://github.com/kirana-style/kirana/pull/552)) ([98664a9](https://github.com/kirana-style/kirana/commit/98664a90970b056b153f3021b28debc2c74dd9fd))

## [0.4.8](https://github.com/kirana-style/kirana/compare/v0.4.7...v0.4.8) (2026-12-16)


### Features

* a call of String() with a known value is folded ([#523](https://github.com/kirana-style/kirana/pull/523)) ([4651974](https://github.com/kirana-style/kirana/commit/4651974e9735b816f0ceda96b66f43ac563a739b))
* a name export * makes ambiguous is reported, not dropped ([#497](https://github.com/kirana-style/kirana/pull/497)) ([fa1376e](https://github.com/kirana-style/kirana/commit/fa1376eef7ee46f5188396782f50d8c8c7952908))
* a property the table does not know can be listed in the config ([#503](https://github.com/kirana-style/kirana/pull/503)) ([4b9a1e7](https://github.com/kirana-style/kirana/commit/4b9a1e76f8f3b59d4314273a9430796f6eea3c5f))
* a relation reads its nearest anchor ([#517](https://github.com/kirana-style/kirana/pull/517)) ([a01d0f3](https://github.com/kirana-style/kirana/commit/a01d0f37b4feef4ffbb0b2c64bd14770a94eaf03))
* a style entry whose read finds no key is reported ([#498](https://github.com/kirana-style/kirana/pull/498)) ([4187bd0](https://github.com/kirana-style/kirana/commit/4187bd018d0f4d05a1e69d750d61c0c523b6f064))
* missing-key covers arrays, relations, keyframes and variants ([#500](https://github.com/kirana-style/kirana/pull/500)) ([b07007b](https://github.com/kirana-style/kirana/commit/b07007bec88b66a066ca951fbabf5205e454043b))
* states for kirana primitives 0.4.6 and bits-ui 2.24.1 ([#529](https://github.com/kirana-style/kirana/pull/529)) ([c450a3f](https://github.com/kirana-style/kirana/commit/c450a3fe6503a3e901cc232482935bed5add0d7a))
* the stylesheet has a source map ([#506](https://github.com/kirana-style/kirana/pull/506)) ([d9ab2b8](https://github.com/kirana-style/kirana/commit/d9ab2b859b93941e0a15e6261765bcf8843433ed))
* the stylesheet's source map in a build ([#515](https://github.com/kirana-style/kirana/pull/515)) ([9ee7b56](https://github.com/kirana-style/kirana/commit/9ee7b564e0f13b18995f888a0ad8d56c31cc3fae))


### Bug fixes

* a constant folded to a literal goes once nothing reads it ([#495](https://github.com/kirana-style/kirana/pull/495)) ([281e3d7](https://github.com/kirana-style/kirana/commit/281e3d742b55cc298a473e3a067da3415c4ed0a5))
* a container style query is not read as a container name ([#512](https://github.com/kirana-style/kirana/pull/512)) ([cd55acf](https://github.com/kirana-style/kirana/commit/cd55acf65db43b09fda481b37f013ad1dca56310))
* a namespace import holds the names export * brings ([#492](https://github.com/kirana-style/kirana/pull/492)) ([f4cb274](https://github.com/kirana-style/kirana/commit/f4cb274719b2739d825718611e58d96868e137b5))
* a number becomes text as javascript makes it ([#524](https://github.com/kirana-style/kirana/pull/524)) ([7c33e16](https://github.com/kirana-style/kirana/commit/7c33e160b7181662e75970ebead91d73f0266e45))
* a query and its negation are not reported as ambiguous ([#502](https://github.com/kirana-style/kirana/pull/502)) ([d00c7f2](https://github.com/kirana-style/kirana/commit/d00c7f29b1a4624cccd115284644f4a891282aa2))
* a quick fix no longer depends on the client returning its data ([#488](https://github.com/kirana-style/kirana/pull/488)) ([7f96410](https://github.com/kirana-style/kirana/commit/7f96410f3ec8377494895e5dedfbb3b1b0252bd4))
* a select target kept at runtime is written as its selector ([#491](https://github.com/kirana-style/kirana/pull/491)) ([20dcca0](https://github.com/kirana-style/kirana/commit/20dcca039a0452fc5537bb55a2a63cd581a48d99))
* a string becomes a number as javascript makes it ([#522](https://github.com/kirana-style/kirana/pull/522)) ([66a7409](https://github.com/kirana-style/kirana/commit/66a740907dd292e064c84d37be8df557e6dc81ce))
* a token, keyframe or query helper cannot end the style element ([#513](https://github.com/kirana-style/kirana/pull/513)) ([ec55123](https://github.com/kirana-style/kirana/commit/ec55123979e5eb2897e0d7d437af0cee0f6348d7))
* a type-only export * is not followed ([#493](https://github.com/kirana-style/kirana/pull/493)) ([886dcae](https://github.com/kirana-style/kirana/commit/886dcae8a15ece6ba9ce81086ea79d81fee4280d))
* a value cannot end the style element its stylesheet is inlined in ([#501](https://github.com/kirana-style/kirana/pull/501)) ([3fa7031](https://github.com/kirana-style/kirana/commit/3fa70315501bac0e576fd1eb0b9a6afab83bec92))
* a value read from an object by a token's key is found ([#489](https://github.com/kirana-style/kirana/pull/489)) ([385d063](https://github.com/kirana-style/kirana/commit/385d0631385c2388787615463a15f058f3672eff))
* an array is read by an index's canonical text alone ([#525](https://github.com/kirana-style/kirana/pull/525)) ([8ea5b50](https://github.com/kirana-style/kirana/commit/8ea5b50b456466759d4b22df8aa44a195b4d96a4))
* init --workspace on nuxt brings node's types for its alias ([#480](https://github.com/kirana-style/kirana/pull/480)) ([604fdac](https://github.com/kirana-style/kirana/commit/604fdac1861e098747599a1a1e1ddb7459854a75))
* sx is typed on preact 11's elements ([#530](https://github.com/kirana-style/kirana/pull/530)) ([18e1281](https://github.com/kirana-style/kirana/commit/18e1281599284cac6dbf8302ca63903cac0f24f9))
* the check after a write judges no relation it read half of ([#481](https://github.com/kirana-style/kirana/pull/481)) ([a51149d](https://github.com/kirana-style/kirana/commit/a51149db3cdd28d7b6b0d23ac44e1cf0e313da19))
* the container helper reads a name written in its query ([#514](https://github.com/kirana-style/kirana/pull/514)) ([2bcea67](https://github.com/kirana-style/kirana/commit/2bcea67683ecbe921bca519f2f648eef4a86ba56))
* the css modules codemod reads the config's property list ([#511](https://github.com/kirana-style/kirana/pull/511)) ([738bdb7](https://github.com/kirana-style/kirana/commit/738bdb796dda4c3d4c1703b80cdd1df7738149ec))
* ui outdated leaves out an item whose new version changes nothing ([#505](https://github.com/kirana-style/kirana/pull/505)) ([5a277d8](https://github.com/kirana-style/kirana/commit/5a277d8c12b3365e6c1746dba9c8d9ca822780ee))
* used by counts a style given to a component ([#516](https://github.com/kirana-style/kirana/pull/516)) ([00eaf3a](https://github.com/kirana-style/kirana/commit/00eaf3af985cfe46e65c54832e227952a94317d2))
* used by counts only the elements a style can reach ([#509](https://github.com/kirana-style/kirana/pull/509)) ([3b1338b](https://github.com/kirana-style/kirana/commit/3b1338be2ad277c91eb5ea216796a7019feb3cf8))


### Performance

* dependency edges and the dropped-import walk take linear time ([#494](https://github.com/kirana-style/kirana/pull/494)) ([6573a1d](https://github.com/kirana-style/kirana/commit/6573a1d03479a521a472e6fdf9a60da12d17be35))
* one dynamic style does not make its whole object dynamic ([#519](https://github.com/kirana-style/kirana/pull/519)) ([446f746](https://github.com/kirana-style/kirana/commit/446f746bf08ad65030ee1c036e1fd60eaf8d09b3))
* opening a session does not walk the folders above its root ([#520](https://github.com/kirana-style/kirana/pull/520)) ([4dcff7c](https://github.com/kirana-style/kirana/commit/4dcff7c48869df24dcb4a1cdbe9b9dff4a97c7bb))
* **site:** fingerprinted files are cached for a year ([#487](https://github.com/kirana-style/kirana/pull/487)) ([40814b1](https://github.com/kirana-style/kirana/commit/40814b1df772ab41d9ba0991ec1514bdb81961ba))


### Documentation

* nearest beside within on the conditions and editor pages ([#518](https://github.com/kirana-style/kirana/pull/518)) ([9bbd2b2](https://github.com/kirana-style/kirana/commit/9bbd2b21c3a9c5f9a00710c5124431b7fdda42a7))
* take the benchmarks of kirana 0.4.7 from kirana-lab ([#483](https://github.com/kirana-style/kirana/pull/483)) ([3e63204](https://github.com/kirana-style/kirana/commit/3e632047df9a6e9a4c6eaea024a58c44f1aeb3c5))
* the analog steps are analog 3's, and examples on current majors ([#531](https://github.com/kirana-style/kirana/pull/531)) ([221c93c](https://github.com/kirana-style/kirana/commit/221c93c3e3cdb1fa88be9e32e46828dd58cc0bff))
* the cli page says what ui outdated counts without listing ([#508](https://github.com/kirana-style/kirana/pull/508)) ([50253f3](https://github.com/kirana-style/kirana/commit/50253f3532a0c10337df3f80c071b5de97d52d06))
* the headless library is named kirana primitives ([#507](https://github.com/kirana-style/kirana/pull/507)) ([85a06dc](https://github.com/kirana-style/kirana/commit/85a06dc8f6d5ce4768fbbab4845e49936ab6bd08))
* the readme names the playground, and its sample is current ([#521](https://github.com/kirana-style/kirana/pull/521)) ([d41215d](https://github.com/kirana-style/kirana/commit/d41215d0a1bd5b7bde1cd2e1e3b3e8744a816414))


### Dependencies

* oxc 0.163, bun 1.4.5, svelte 5.61 and the minor moves ([#528](https://github.com/kirana-style/kirana/pull/528)) ([02b72dc](https://github.com/kirana-style/kirana/commit/02b72dc6d0556ae32877f3b1a8ccf32279dc4c64))
* the cloudflare vite plugin 2, on cloudflare.config.ts ([#482](https://github.com/kirana-style/kirana/pull/482)) ([1609aab](https://github.com/kirana-style/kirana/commit/1609aabb8c6b71d17370bf3f7e82ee1e163ee4a8))

## [0.4.7](https://github.com/kirana-style/kirana/compare/v0.4.6...v0.4.7) (2026-12-12)


### Features

* a registry build checks each item as ui add would install it ([#473](https://github.com/kirana-style/kirana/pull/473)) ([f02d4af](https://github.com/kirana-style/kirana/commit/f02d4afd7f2795cf733b9c869a2d0ccf1669b1ff))
* dense names for the tokens javascript names ([#434](https://github.com/kirana-style/kirana/pull/434)) ([cf4755a](https://github.com/kirana-style/kirana/commit/cf4755a78a2a81b4b2e58bda666365dd528ea20c))
* editor quick fixes, element definitions, richer hovers, watchers ([#463](https://github.com/kirana-style/kirana/pull/463)) ([7c4813a](https://github.com/kirana-style/kirana/commit/7c4813a27295a6b919e2d375fc1923a17cd0d140))
* every package declares the node versions it supports ([#430](https://github.com/kirana-style/kirana/pull/430)) ([92217fb](https://github.com/kirana-style/kirana/commit/92217fbea69ee62390cab0219867a1fe20ae7ac6))
* init --base switches the base of a project already set up ([#419](https://github.com/kirana-style/kirana/pull/419)) ([af9161f](https://github.com/kirana-style/kirana/commit/af9161f125bd708d257dbbc015c68d588698db85))
* states for bits-ui 2.23 and ui-sdk beta.24, with oxc 0.162 ([#416](https://github.com/kirana-style/kirana/pull/416)) ([9be2022](https://github.com/kirana-style/kirana/commit/9be20221d4cf77964e9e0d72644bef6d11cc58bc))
* states for kirana primitives 0.4.4, bits-ui 2.24 and ui-sdk beta.25 ([#443](https://github.com/kirana-style/kirana/pull/443)) ([aa14316](https://github.com/kirana-style/kirana/commit/aa14316a6e0b1b33bece6eb39860dc86de825473))
* the mark in blue, and kirana.style in the bloom design ([#420](https://github.com/kirana-style/kirana/pull/420)) ([966e4be](https://github.com/kirana-style/kirana/commit/966e4bee964aa52f6fd885ff3a511e932c85baa6))
* warn on a misspelt `@supports` condition ([#474](https://github.com/kirana-style/kirana/pull/474)) ([d295569](https://github.com/kirana-style/kirana/commit/d29556918df824b1ebda9291028baf5ad9ca028e))
* warn on misspelt colours, media features and obsolete properties ([#462](https://github.com/kirana-style/kirana/pull/462)) ([bbdd8a2](https://github.com/kirana-style/kirana/commit/bbdd8a272ec298a4cb686172f74a412c4226e7c4))


### Bug fixes

* adapters see every changed file and report every error ([#454](https://github.com/kirana-style/kirana/pull/454)) ([680e76b](https://github.com/kirana-style/kirana/commit/680e76b1062f1eefddb0bfd263d5e751c20dc3ee))
* check fails on a missing path and keeps --format json to json ([#451](https://github.com/kirana-style/kirana/pull/451)) ([7f16561](https://github.com/kirana-style/kirana/commit/7f1656151c9af7195d0a52a5499bea643724ad77))
* check shows the source of a project-wide diagnostic ([#475](https://github.com/kirana-style/kirana/pull/475)) ([ba3df67](https://github.com/kirana-style/kirana/commit/ba3df67b1be8e6f73414b3b38ac919316c6ed39a))
* completion only inside styles, and a variant's hover is its card ([#449](https://github.com/kirana-style/kirana/pull/449)) ([f7baa90](https://github.com/kirana-style/kirana/commit/f7baa9049b440dfa401942dfe6aa4ee4b2da7fbb))
* diagnostic codes run without a gap ([#432](https://github.com/kirana-style/kirana/pull/432)) ([4b30b8b](https://github.com/kirana-style/kirana/commit/4b30b8b59b257b8ab211978bb3db99e5df5a2a24))
* diagnostics name files outside the project relative to it ([#428](https://github.com/kirana-style/kirana/pull/428)) ([6b162cd](https://github.com/kirana-style/kirana/commit/6b162cd6c6d3e6569e9ada9f6b2853da57e05544))
* every adapter rereads changed files and a changed configuration ([#464](https://github.com/kirana-style/kirana/pull/464)) ([695a54b](https://github.com/kirana-style/kirana/commit/695a54bed50d70ecaacb780b2039d3ba9b429143))
* if() values, (type:--var) utilities, the hint for a default key ([#452](https://github.com/kirana-style/kirana/pull/452)) ([71b2846](https://github.com/kirana-style/kirana/commit/71b28464b1c849b2ef58cd566af626ab70dc176d))
* init --workspace on nuxt maps the package in nuxt.config's alias ([#418](https://github.com/kirana-style/kirana/pull/418)) ([2f2f2d8](https://github.com/kirana-style/kirana/commit/2f2f2d83d80c6bfbc8e59be964a81b31c37c077b))
* migrate stylex keeps props() on packages, reports what it leaves ([#453](https://github.com/kirana-style/kirana/pull/453)) ([3babdfd](https://github.com/kirana-style/kirana/commit/3babdfd9d89ed24ce49873ad31b3a1aaa4f4bce6))
* no file target in .git, check takes ./-paths, warnings counted ([#472](https://github.com/kirana-style/kirana/pull/472)) ([7694b4f](https://github.com/kirana-style/kirana/commit/7694b4fba13c1461fa074c919b9b31b35d80cb0e))
* peer ranges and the eslint plugin's version match what ships ([#461](https://github.com/kirana-style/kirana/pull/461)) ([75ca1e9](https://github.com/kirana-style/kirana/commit/75ca1e9b1fabdc4962fe3200be13a68725d9920a))
* registry paths take the characters routers use ([#460](https://github.com/kirana-style/kirana/pull/460)) ([696bcc0](https://github.com/kirana-style/kirana/commit/696bcc0acf9c1b23ebd81373378c60c312bc4ded))
* the server starts from a subfolder, a spaced path, a fixed config ([#450](https://github.com/kirana-style/kirana/pull/450)) ([93215e9](https://github.com/kirana-style/kirana/commit/93215e9c8c1191a0413d0c89f52b8d9562ce8b63))
* ui add runs no shell on names and paths from a registry ([#455](https://github.com/kirana-style/kirana/pull/455)) ([545dfbc](https://github.com/kirana-style/kirana/commit/545dfbc3770833dcf2f937475b8568dbcc0c4412))
* ui add's inlined icons retry, a few at a time, within a deadline ([#417](https://github.com/kirana-style/kirana/pull/417)) ([8ffc145](https://github.com/kirana-style/kirana/commit/8ffc145d0e0b8313fffe1ea7ea45e25a3bf79556))
* ui preset and update run the project's formatter on what they write ([#406](https://github.com/kirana-style/kirana/pull/406)) ([a95a8e6](https://github.com/kirana-style/kirana/commit/a95a8e6547c4b0ccf59e3c0544f2e85d6aac8556))
* workspace warning totals, config key paths, migrate hunks ([#466](https://github.com/kirana-style/kirana/pull/466)) ([4b23bb8](https://github.com/kirana-style/kirana/commit/4b23bb8aa827c98d3d73625ec1ab0ebb44c9d359))


### Performance

* a call marked pure no longer keeps a style module's imports ([#439](https://github.com/kirana-style/kirana/pull/439)) ([cab7f21](https://github.com/kirana-style/kirana/commit/cab7f2195759a251dcb447dba593d8c3027c0fbb))
* angular and ember use the page's shared runtime instance ([#476](https://github.com/kirana-style/kirana/pull/476)) ([9b56bb1](https://github.com/kirana-style/kirana/commit/9b56bb14f0c85965a930db6b1ed8231bed88544b))
* component saves and bundler-provided imports keep the caches ([#456](https://github.com/kirana-style/kirana/pull/456)) ([48935c3](https://github.com/kirana-style/kirana/commit/48935c345be92144a18142ec8cd23f3caa519c35))
* inlay hints for the visible range, lenses and colours cached ([#424](https://github.com/kirana-style/kirana/pull/424)) ([688369f](https://github.com/kirana-style/kirana/commit/688369f9d3a7f9ee395d3eb455f57f4a3d2860a5))
* kept driver answers, no block source maps, a faster project check ([#467](https://github.com/kirana-style/kirana/pull/467)) ([adddbe0](https://github.com/kirana-style/kirana/commit/adddbe0d22259d69bf2e2af79352375b641b4129))
* no `@property` rule for a token that registers nothing ([#429](https://github.com/kirana-style/kirana/pull/429)) ([589412b](https://github.com/kirana-style/kirana/commit/589412b31b530b062391fc30ac1729b41d4eacf6))
* one namespace object per module, unchanged compiles keep caches ([#477](https://github.com/kirana-style/kirana/pull/477)) ([a26d523](https://github.com/kirana-style/kirana/commit/a26d523f2147937a22dd67817d0ef98bb303dfdc))
* one shared runtime, dense markers and keys, folded calc() ([#468](https://github.com/kirana-style/kirana/pull/468)) ([0737c9b](https://github.com/kirana-style/kirana/commit/0737c9b4d78ecde500f953e1e911ffd1e32e7771))
* published javascript leaves its doc comments to the declarations ([#433](https://github.com/kirana-style/kirana/pull/433)) ([56480ed](https://github.com/kirana-style/kirana/commit/56480ed8213cc5dbefdb24f533bc2687b18fb949))
* shared derived rules, :root by value, and shorter sx calls ([#457](https://github.com/kirana-style/kirana/pull/457)) ([9b85148](https://github.com/kirana-style/kirana/commit/9b85148a5affbd602f30c1e1a6cce986ae5978dd))
* the changelog ships only in core and the compiler ([#426](https://github.com/kirana-style/kirana/pull/426)) ([58cb139](https://github.com/kirana-style/kirana/commit/58cb13920a49af01980b3f27c31e84efb0cdceb1))
* the native engine is 14 % smaller at the same speed ([#425](https://github.com/kirana-style/kirana/pull/425)) ([c353769](https://github.com/kirana-style/kirana/commit/c35376956a32d050ebc311762fd75407498dae77))


### Documentation

* codes before 1.0, dense names by host, and the node floor ([#448](https://github.com/kirana-style/kirana/pull/448)) ([db0d58d](https://github.com/kirana-style/kirana/commit/db0d58dbd5cff675f7e2adc571fd4ff543e2d7e5))
* no private ids, the bloom design, and the docs checked against … ([#422](https://github.com/kirana-style/kirana/pull/422)) ([8741126](https://github.com/kirana-style/kirana/commit/8741126654fe594cdaa477a0b78a549ecde65e97))
* status and roadmap catch up with the editor, rolldown's watching ([#478](https://github.com/kirana-style/kirana/pull/478)) ([ed7f879](https://github.com/kirana-style/kirana/commit/ed7f87965f884a2e9fb6297a332431a61c0acf8d))
* take the benchmarks of kirana 0.4.6 from kirana-lab ([#408](https://github.com/kirana-style/kirana/pull/408)) ([3f3682b](https://github.com/kirana-style/kirana/commit/3f3682b7c17b2246aefbca5061182ca108cc2d1d))
* the rust binary is for checks and development, not a release ([#435](https://github.com/kirana-style/kirana/pull/435)) ([111ebc9](https://github.com/kirana-style/kirana/commit/111ebc949183ca6487272e9559aeb0ee04d3e108))


### Dependencies

* bump @astrojs/compiler-rs from 0.5.3 to 0.6.0 in the minor-and-patch group across 1 directory ([#446](https://github.com/kirana-style/kirana/pull/446)) ([f310402](https://github.com/kirana-style/kirana/commit/f3104028936e53c79ee476fc659796bb3126ec88))
* napi 3.17, with the wasm runtime 1.3 and emnapi beta.6 ([#438](https://github.com/kirana-style/kirana/pull/438)) ([48b2ffc](https://github.com/kirana-style/kirana/commit/48b2ffcc5d610f92141f8ec26bd95d8028f6e2f4))
* serde_json 1.0.157, past three rustsec advisories ([#415](https://github.com/kirana-style/kirana/pull/415)) ([e782316](https://github.com/kirana-style/kirana/commit/e782316995bd5061518ecc6ba6cbb22c21285f7f))
* string_wizard 1.5, playwright 1.66 and the minor moves ([#445](https://github.com/kirana-style/kirana/pull/445)) ([2ce5fc3](https://github.com/kirana-style/kirana/commit/2ce5fc3e184296577609f3b07c7fd0436677e4ca))
* vite+ 1.10, with tsrs in place of typescript ([#437](https://github.com/kirana-style/kirana/pull/437)) ([9283fb0](https://github.com/kirana-style/kirana/commit/9283fb01556479abaac93cfa51722e4ec112a920))

## [0.4.6](https://github.com/kirana-style/kirana/compare/v0.4.5...v0.4.6) (2026-12-06)


### Features

* init --template --with writes the files of a template's options ([#404](https://github.com/kirana-style/kirana/pull/404)) ([d7fadaa](https://github.com/kirana-style/kirana/commit/d7fadaa9a306e40f99da722201b44f568a4c57ce))
* init --template adds the items a template's files import ([#400](https://github.com/kirana-style/kirana/pull/400)) ([0c65e3f](https://github.com/kirana-style/kirana/commit/0c65e3f60b8a69c2f7a609f767e88b89d2e44055))
* init --template sets up a cloned repository and fills in {name} ([#396](https://github.com/kirana-style/kirana/pull/396)) ([5f71502](https://github.com/kirana-style/kirana/commit/5f715023e8c83c519489f6bd2e7d85c111966225))
* init and ui add run the project's formatter on what they write ([#394](https://github.com/kirana-style/kirana/pull/394)) ([8e90168](https://github.com/kirana-style/kirana/commit/8e901685f7f4b0ce49a059397af070147247bf05))


### Bug fixes

* a theme declares again the tokens built from what it overrides ([#402](https://github.com/kirana-style/kirana/pull/402)) ([c4b3518](https://github.com/kirana-style/kirana/commit/c4b3518fb9cf95bfd065d06f351340bb0281615d))
* biome's no-conflicting-props reads only the element's own spread ([#392](https://github.com/kirana-style/kirana/pull/392)) ([27e12c5](https://github.com/kirana-style/kirana/commit/27e12c5d7774adcd07809c782fc09f0435ec12f6))
* check with no path checks the project, or the workspace's packages ([#398](https://github.com/kirana-style/kirana/pull/398)) ([5078dae](https://github.com/kirana-style/kirana/commit/5078dae67b2fc54ea31ca85bafd219ddc80d269d))
* init and add find the workspace root's formatter, and say when none ([#401](https://github.com/kirana-style/kirana/pull/401)) ([77cdb11](https://github.com/kirana-style/kirana/commit/77cdb11a6187e6779ad2bf52d193e4bb43e14ffe))
* init and preset name the base's direction provider for --rtl ([#397](https://github.com/kirana-style/kirana/pull/397)) ([ad72bb2](https://github.com/kirana-style/kirana/commit/ad72bb23f87f03364ec1870013370629b50bd1b3))
* one breakpoint spelt two ways is one condition ([#399](https://github.com/kirana-style/kirana/pull/399)) ([0173950](https://github.com/kirana-style/kirana/commit/0173950c505a4ebaabbe193cc03d100a71de53c0))
* solidstart's document styles reach the client's stylesheet ([#403](https://github.com/kirana-style/kirana/pull/403)) ([3cad2b9](https://github.com/kirana-style/kirana/commit/3cad2b9521fb732b869d38a15ce39344f26dc76e))
* ui add's icons: phosphor names on vue and svelte, aria-hidden inline ([#391](https://github.com/kirana-style/kirana/pull/391)) ([8e5ba73](https://github.com/kirana-style/kirana/commit/8e5ba7318a59d78f4d98e0391328c5625c9f33e2))


### Documentation

* a states rule in the kirana skill, and the scheme a registry sets ([#393](https://github.com/kirana-style/kirana/pull/393)) ([88639c2](https://github.com/kirana-style/kirana/commit/88639c2b7116cc878edd497153481b30e3a1b213))


### Dependencies

* vite+ 1.9.0, with vite 8.4.0, vitest 5.1.2 and oxlint 1.96.0 ([#389](https://github.com/kirana-style/kirana/pull/389)) ([b2da0dc](https://github.com/kirana-style/kirana/commit/b2da0dc2e37b43a3343f48872383e29c2d7591f2))

## [0.4.5](https://github.com/kirana-style/kirana/compare/v0.4.4...v0.4.5) (2026-12-03)


### Features

* states for kirana ui 0.4.3 and react aria 1.23 ([#388](https://github.com/kirana-style/kirana/pull/388)) ([e15b370](https://github.com/kirana-style/kirana/commit/e15b3703db211961a3eeae5a13f34b44e9ca18aa))
* states for kirana ui primitives 0.4.2 ([#375](https://github.com/kirana-style/kirana/pull/375)) ([57c963b](https://github.com/kirana-style/kirana/commit/57c963b73f4b565c6c725a3be317ac334b65c773))
* states for reka ui 2.12 ([#384](https://github.com/kirana-style/kirana/pull/384)) ([e2fdbdf](https://github.com/kirana-style/kirana/commit/e2fdbdf84732dfdf1792c427e46c930f13f94ca0))
* states for ui-sdk beta.19 ([#385](https://github.com/kirana-style/kirana/pull/385)) ([f0e7387](https://github.com/kirana-style/kirana/commit/f0e7387cdaad4c021a711fbd9348b63d02a9e8b8))


### Bug fixes

* angular cli builders run under yarn plug'n'play ([#377](https://github.com/kirana-style/kirana/pull/377)) ([4364da4](https://github.com/kirana-style/kirana/commit/4364da4a16faacd64a7e0312b9e379b378331990))
* imports resolve past a tsconfig that cannot be loaded ([#376](https://github.com/kirana-style/kirana/pull/376)) ([c72eb3f](https://github.com/kirana-style/kirana/commit/c72eb3fd3a9f5546d7e8f853aee96eceeed22ac0))
* nuxt in a workspace lists the shared stylesheet from the app's root ([#380](https://github.com/kirana-style/kirana/pull/380)) ([9c660ea](https://github.com/kirana-style/kirana/commit/9c660eaf3af18b2e5dd902a884ae1fc9417f2a76))


### Documentation

* take the benchmarks of kirana 0.4.4 from kirana-lab ([#366](https://github.com/kirana-style/kirana/pull/366)) ([98c8f89](https://github.com/kirana-style/kirana/commit/98c8f899ee52ccb06598c480428e05191830b4c8))
* what the docs say of kirana ui and its primitives ([#381](https://github.com/kirana-style/kirana/pull/381)) ([f259174](https://github.com/kirana-style/kirana/commit/f259174741987774f8f79857047ac14f3055bfb3))


### Dependencies

* bump @ui-sdk/core to beta.23 and pin-project-lite to 0.2.19 ([#387](https://github.com/kirana-style/kirana/pull/387)) ([b0940b6](https://github.com/kirana-style/kirana/commit/b0940b6aef5a24834017ab4cd78e49095bf46690))
* bump napi from 3.16.2 to 3.16.3 in /packages/kirana in the minor-and-patch group across 1 directory ([#378](https://github.com/kirana-style/kirana/pull/378)) ([943effe](https://github.com/kirana-style/kirana/commit/943effea07cc233f6dcbb23b701c9bda8abfdd63))
* bump the minor-and-patch group across 1 directory with 16 updates ([#386](https://github.com/kirana-style/kirana/pull/386)) ([f1fae2a](https://github.com/kirana-style/kirana/commit/f1fae2aff8ffbd56d0156277520d7c29f1eede1d))
* bump the minor-and-patch group in /packages/kirana with 2 updates ([#371](https://github.com/kirana-style/kirana/pull/371)) ([1549bf1](https://github.com/kirana-style/kirana/commit/1549bf1604c8633d41fd1d05ac499cb98718c62f))
* bump the napi group in /packages/kirana with 2 updates ([#370](https://github.com/kirana-style/kirana/pull/370)) ([f9649ea](https://github.com/kirana-style/kirana/commit/f9649eaea2c89be57bc1402bf492b5344db596f4))
* bump vscode-languageclient from 11.0.0 to 12.0.0 ([#374](https://github.com/kirana-style/kirana/pull/374)) ([66b74e0](https://github.com/kirana-style/kirana/commit/66b74e0f57015e55b1497b3b53decc1de814ab9a))
* oxc 0.160.0 ([#383](https://github.com/kirana-style/kirana/pull/383)) ([e707368](https://github.com/kirana-style/kirana/commit/e707368f01b943c8533933f65e47f24b9ae3341c))

## [0.4.4](https://github.com/kirana-style/kirana/compare/v0.4.3...v0.4.4) (2026-11-30)


### Features

* a key written with & under a target is the element's own state ([#357](https://github.com/kirana-style/kirana/pull/357)) ([a4fe3f6](https://github.com/kirana-style/kirana/commit/a4fe3f600af5075b1b9b962e3da3da77be2e4857))
* a template's readme names the package manager's own commands ([#365](https://github.com/kirana-style/kirana/pull/365)) ([8d02940](https://github.com/kirana-style/kirana/commit/8d029404a3c428a9c6fc58b7cfebee802997a57e))
* angular icons from @lucide/angular, on a host, checked by build ([#359](https://github.com/kirana-style/kirana/pull/359)) ([9fdcaa0](https://github.com/kirana-style/kirana/commit/9fdcaa0caadb67737ee1f62773ca1c64d51e6e48))
* registry builds can be keyed by framework and base ([#361](https://github.com/kirana-style/kirana/pull/361)) ([6fe117d](https://github.com/kirana-style/kirana/commit/6fe117d56ade5348ff35c793f736e8ba02a6d502))
* registry items take an empty build and files built per base ([#355](https://github.com/kirana-style/kirana/pull/355)) ([065765b](https://github.com/kirana-style/kirana/commit/065765b207f03557e31da21736cfa2df3006bf59))


### Bug fixes

* init --template runs under deno and says how to go on ([#360](https://github.com/kirana-style/kirana/pull/360)) ([dfd2859](https://github.com/kirana-style/kirana/commit/dfd2859033601a70de51e22f47cbaefaf9121634))
* resolve and read installed packages under yarn plug'n'play ([#364](https://github.com/kirana-style/kirana/pull/364)) ([642a469](https://github.com/kirana-style/kirana/commit/642a4690218f56b2fe84c78a0401b59248d634ed))
* token-namespace-shared counts only the token groups a project uses ([#363](https://github.com/kirana-style/kirana/pull/363)) ([f1eb992](https://github.com/kirana-style/kirana/commit/f1eb9929b620c7e974591f9105933de053e3396e))
* ui add counts infos only in the project's own files ([#362](https://github.com/kirana-style/kirana/pull/362)) ([c0b8a88](https://github.com/kirana-style/kirana/commit/c0b8a88c25b147b3e3799767cb713c94a06360de))
* ui add, init, update and preset print infos as a count ([#356](https://github.com/kirana-style/kirana/pull/356)) ([d0990fd](https://github.com/kirana-style/kirana/commit/d0990fd584c2b76d68ffe306219517151afbb03b))


### Performance

* compiled modules drop the constants only their styles read ([#354](https://github.com/kirana-style/kirana/pull/354)) ([fda3549](https://github.com/kirana-style/kirana/commit/fda35494d63f9cb5907459c1dbde28fcf3ac3e77))

## [0.4.3](https://github.com/kirana-style/kirana/compare/v0.4.2...v0.4.3) (2026-11-26)


### Features

* a registry names the runtime a base needs, and ui init checks it ([#331](https://github.com/kirana-style/kirana/pull/331)) ([15a0f7a](https://github.com/kirana-style/kirana/commit/15a0f7ab4d246f2cb9c958bbb192feb228227e78))
* diagnostics name the fix, and the site says what the compiler really does ([#349](https://github.com/kirana-style/kirana/pull/349)) ([445ea16](https://github.com/kirana-style/kirana/commit/445ea16ba0e4ef01dd693feb83c1bddb051047dc))
* states for kirana ui primitives 0.4 and ui-sdk beta.17 ([#345](https://github.com/kirana-style/kirana/pull/345)) ([dd5bec3](https://github.com/kirana-style/kirana/commit/dd5bec328c925fa8942d624a91869aa4197acfe5))
* states for kirana ui primitives 0.4.1 ([#351](https://github.com/kirana-style/kirana/pull/351)) ([844947a](https://github.com/kirana-style/kirana/commit/844947a47552190dcd03466bd83b93e82914c4be))
* the browser engine writes a production build's dense names ([#352](https://github.com/kirana-style/kirana/pull/352)) ([f94cb83](https://github.com/kirana-style/kirana/commit/f94cb8369d6e1281456cc9e50313615716c7d1d0))
* ui add tells a reformatted file from a changed one ([#334](https://github.com/kirana-style/kirana/pull/334)) ([de3cfbb](https://github.com/kirana-style/kirana/commit/de3cfbb71d7bbfa99a565a05e1389bb3feeeac03))
* ui-sdk's states name every attribute its parts write ([#330](https://github.com/kirana-style/kirana/pull/330)) ([e071b60](https://github.com/kirana-style/kirana/commit/e071b6030fb3afe5ef867b3d609602e9d45924b0))


### Bug fixes

* editor completions offer the keywords css writes in mixed case ([#348](https://github.com/kirana-style/kirana/pull/348)) ([f3ee09d](https://github.com/kirana-style/kirana/commit/f3ee09daf2b2972189d49df2c2914fd70530e6af))
* jsx detection follows the tsconfig's extends ([#329](https://github.com/kirana-style/kirana/pull/329)) ([88d6feb](https://github.com/kirana-style/kirana/commit/88d6febb6e76ac45d1bb8f30079b96938c6ddf1b))
* mdn-data 2.38.1 for color-interpolation and margin-trim values ([#346](https://github.com/kirana-style/kirana/pull/346)) ([b08789c](https://github.com/kirana-style/kirana/commit/b08789c96b7950c19f297ff7c118e8cac8081211))
* ui init gives a static page its colour scheme before the script runs ([#342](https://github.com/kirana-style/kirana/pull/342)) ([fc8fdb9](https://github.com/kirana-style/kirana/commit/fc8fdb917633aac27faa58a2c563e4644942d559))
* ui init on angular cli imports the document first ([#332](https://github.com/kirana-style/kirana/pull/332)) ([566284e](https://github.com/kirana-style/kirana/commit/566284e76b7b7719009cb97fce980a90105289bd))
* ui init refuses flags and a template its preset disagrees with ([#341](https://github.com/kirana-style/kirana/pull/341)) ([b1e2b9a](https://github.com/kirana-style/kirana/commit/b1e2b9a6c6bbe6c79fd4269c1be698c121a94ef8))
* ui preset and init hold a preset to the project's framework ([#347](https://github.com/kirana-style/kirana/pull/347)) ([bcf6fbe](https://github.com/kirana-style/kirana/commit/bcf6fbe9d18f534011fde69e09d34945104ccc3a))


### Documentation

* dense name figures read the lab's hashed build, not dense against dense ([#353](https://github.com/kirana-style/kirana/pull/353)) ([32634b5](https://github.com/kirana-style/kirana/commit/32634b5cc90ca0e8de225e97ab97fa7048605fc8))


### Dependencies

* bump the minor-and-patch group in /packages/kirana with 3 updates ([#338](https://github.com/kirana-style/kirana/pull/338)) ([5c177aa](https://github.com/kirana-style/kirana/commit/5c177aa11b9ef141d39bbab308f82e26db8b50f9))
* bump the oxc group in /packages/kirana with 8 updates ([#337](https://github.com/kirana-style/kirana/pull/337)) ([e7b3648](https://github.com/kirana-style/kirana/commit/e7b364802e482a404e262638fdb30d4f6d9a6fe8))
* bun minor and patch group, 21 updates, without mdn-data ([#340](https://github.com/kirana-style/kirana/pull/340)) ([d78aaed](https://github.com/kirana-style/kirana/commit/d78aaed3f7753772b457a1544a6f55c5d22c8dcf))
* vite+ 1.8.0, with vitest 5.1.1 and tsrs beta.tsrs4 ([#335](https://github.com/kirana-style/kirana/pull/335)) ([2d32f11](https://github.com/kirana-style/kirana/commit/2d32f11170177bd1410765b02e3130140fbc5aba))

## [0.4.2](https://github.com/kirana-style/kirana/compare/v0.4.1...v0.4.2) (2026-11-20)


### Features

* a registry's index names its default base per framework ([#313](https://github.com/kirana-style/kirana/pull/313)) ([78fc69a](https://github.com/kirana-style/kirana/commit/78fc69af98a0faece93ec559511e3224183ba408))
* solid 2: sx typed on @solidjs/web, detected, and a ui template ([#323](https://github.com/kirana-style/kirana/pull/323)) ([ebe87a1](https://github.com/kirana-style/kirana/commit/ebe87a1d153550b9457c9a67fefb8efde2a043e2))
* states for kirana ui primitives 0.2.0 and ui-sdk beta.9 ([#319](https://github.com/kirana-style/kirana/pull/319)) ([3416593](https://github.com/kirana-style/kirana/commit/3416593feb9c0b3176d7812fa53d017a5bf8105a))
* states for kirana ui primitives 0.3.0 and ng-primitives 0.132.0 ([#327](https://github.com/kirana-style/kirana/pull/327)) ([f2dd41b](https://github.com/kirana-style/kirana/commit/f2dd41be4aa5a24b11fd3fa566ca72feeb5e23ab))
* states vocabularies for ui-sdk and kirana ui primitives ([#312](https://github.com/kirana-style/kirana/pull/312)) ([56533a2](https://github.com/kirana-style/kirana/commit/56533a2f0ad837703dac3d2d7ae673bbf35c0037))
* ui build's versions per framework and base ([#324](https://github.com/kirana-style/kirana/pull/324)) ([0f03b4d](https://github.com/kirana-style/kirana/commit/0f03b4db96bb35f32d3387e64b172ac8dddec0c4))


### Bug fixes

* a template's anchor counts in a block that imports no kirana ([#289](https://github.com/kirana-style/kirana/pull/289)) ([64aff61](https://github.com/kirana-style/kirana/commit/64aff61ae7761016c1078454e9d0774b4ea912d7))
* an inlined props() call is parenthesised, so an arrow can return it ([#322](https://github.com/kirana-style/kirana/pull/322)) ([32eec93](https://github.com/kirana-style/kirana/commit/32eec930a05fc7f9268f1b0611bd2d2b71957d0b))
* bits ui states name the side and alignment of every floating content ([#304](https://github.com/kirana-style/kirana/pull/304)) ([60332db](https://github.com/kirana-style/kirana/commit/60332dbdc742db5a86474245bf864e3c13a7388b))
* linux engines load beside another kirana engine ([#306](https://github.com/kirana-style/kirana/pull/306)) ([25fc9fe](https://github.com/kirana-style/kirana/commit/25fc9fe2096281819fb5c5d26fb99599a878d599))
* reka ui states name every data-state value reka writes ([#290](https://github.com/kirana-style/kirana/pull/290)) ([7d136c0](https://github.com/kirana-style/kirana/commit/7d136c01f773ca17feb8c712b98ec1fc37c2ea0c))
* the dev stylesheet follows the compiles when vite's hmr is off ([#315](https://github.com/kirana-style/kirana/pull/315)) ([f67dd0e](https://github.com/kirana-style/kirana/commit/f67dd0e43361d35598b5c5791d7fc4066040757f))
* the eslint rule reads a vue, svelte or astro file's script blocks ([#291](https://github.com/kirana-style/kirana/pull/291)) ([d964543](https://github.com/kirana-style/kirana/commit/d9645439f55d467b907d955a7e32856ac1f1cacf))
* the npm release ends once its last package is served ([#283](https://github.com/kirana-style/kirana/pull/283)) ([5a87594](https://github.com/kirana-style/kirana/commit/5a87594c04cf40f017e08285bbacc28898061115))
* ui init on angular cli lists stylesheets in angular.json ([#325](https://github.com/kirana-style/kirana/pull/325)) ([318c5ff](https://github.com/kirana-style/kirana/commit/318c5ffd66f31f0c0ec6471b01a23939c013747e))
* ui init sets up the document on nuxt and sveltekit ([#288](https://github.com/kirana-style/kirana/pull/288)) ([7a486db](https://github.com/kirana-style/kirana/commit/7a486db1f49c3024e6c72157f769fdafcb38fe2f))
* ui installs a workspace font's package in the app that imports it ([#287](https://github.com/kirana-style/kirana/pull/287)) ([e646c1b](https://github.com/kirana-style/kirana/commit/e646c1b9ced12f14f3e187c607e07b9cc1ecd0bb))


### Performance

* styles that read tokens compile once a session ([#305](https://github.com/kirana-style/kirana/pull/305)) ([f765b9e](https://github.com/kirana-style/kirana/commit/f765b9e5d0af6c56c8e63b3c517817be702c5b90))
* the lint rules read the project's diagnostics once per run ([#311](https://github.com/kirana-style/kirana/pull/311)) ([f634a82](https://github.com/kirana-style/kirana/commit/f634a82e6ec06bd159088c0b71b0ec431249e2b7))


### Documentation

* kirana ui on every base, and the docs agree with what shipped ([#328](https://github.com/kirana-style/kirana/pull/328)) ([596629b](https://github.com/kirana-style/kirana/commit/596629bcf135d6a67037e84f2d96aaeb7f868cc6))
* package managers as pills in every install block ([#286](https://github.com/kirana-style/kirana/pull/286)) ([9134ac3](https://github.com/kirana-style/kirana/commit/9134ac3d78d813aeb952b266214b217891e370b3))
* take the benchmarks of kirana 0.4.1 from kirana-lab ([#292](https://github.com/kirana-style/kirana/pull/292)) ([b286d37](https://github.com/kirana-style/kirana/commit/b286d377d8182beeaa66ebbbe7d2a4ce0f60c4e0))
* take the benchmarks of kirana 0.4.1 from kirana-lab ([#316](https://github.com/kirana-style/kirana/pull/316)) ([4723416](https://github.com/kirana-style/kirana/commit/4723416042bf68e676ca1b9e23dc1d22ad12a570))


### Dependencies

* bump string_wizard from 1.2.16 to 1.3.0 in /packages/kirana in the minor-and-patch group ([#296](https://github.com/kirana-style/kirana/pull/296)) ([219f589](https://github.com/kirana-style/kirana/commit/219f5897e7b0cc9ee47eb833af53e164f8a3e879))
* bump the minor-and-patch group with 5 updates ([#318](https://github.com/kirana-style/kirana/pull/318)) ([8023d2a](https://github.com/kirana-style/kirana/commit/8023d2ae1a6f95dbf39f50e79d5bb3d786825dfe))
* emnapi 2.0.0-beta.3, vite+ 1.5.1 and 24 minor updates ([#302](https://github.com/kirana-style/kirana/pull/302)) ([88076a3](https://github.com/kirana-style/kirana/commit/88076a361fca333a0f0e9690129d2ca68c2dbf41))
* oxc 0.158.0 ([#301](https://github.com/kirana-style/kirana/pull/301)) ([da376c6](https://github.com/kirana-style/kirana/commit/da376c6d94df5517bec85727e1e8cdbdb598dc1d))
* vite+ 1.6.0, napi 3.16.2 and minor updates ([#309](https://github.com/kirana-style/kirana/pull/309)) ([9179801](https://github.com/kirana-style/kirana/commit/9179801ccdf657735959aeccbcbd4a738dd84689))
* vite+ 1.7.0, type checked by tsrs, and string_wizard 1.3.2 ([#321](https://github.com/kirana-style/kirana/pull/321)) ([3216b2c](https://github.com/kirana-style/kirana/commit/3216b2ceac6a6f9eefe4f9419a982915221592a2))

## [0.4.1](https://github.com/kirana-style/kirana/compare/v0.4.0...v0.4.1) (2026-11-09)


### Features

* astro react, laravel inertia and solid tanstack start examples ([#280](https://github.com/kirana-style/kirana/pull/280)) ([d581b92](https://github.com/kirana-style/kirana/commit/d581b92714b5e7ef265fef95d90f2c34758929b8))
* ui init from a registry's template, and ui in a monorepo ([#279](https://github.com/kirana-style/kirana/pull/279)) ([1ca6a58](https://github.com/kirana-style/kirana/commit/1ca6a58a93afc979e467df0d228865354383135e))


### Bug fixes

* an astro build runs as a build after its types server closes ([#281](https://github.com/kirana-style/kirana/pull/281)) ([05c386a](https://github.com/kirana-style/kirana/commit/05c386a7727f97952d997ab20e58264e96e69053))
* angular primitives name plain disabled and overlay enter and exit ([#278](https://github.com/kirana-style/kirana/pull/278)) ([0589646](https://github.com/kirana-style/kirana/commit/05896469ed39285b7e22d69994968afbc110963b))
* angular primitives' parts have the states of what they compose ([#275](https://github.com/kirana-style/kirana/pull/275)) ([ec08ebe](https://github.com/kirana-style/kirana/commit/ec08ebecd5344a4d7294bd5b3b4bd87eb6b28f72))
* the biome plugin's presets name no biome release ([#274](https://github.com/kirana-style/kirana/pull/274)) ([85f7a84](https://github.com/kirana-style/kirana/commit/85f7a847236f5b870c11e7f3b6696da5c6739458))
* the linux gnu engines compile their c against glibc 2.17 ([#271](https://github.com/kirana-style/kirana/pull/271)) ([b8a9b8c](https://github.com/kirana-style/kirana/commit/b8a9b8c24ed68ba8066d416cddc64c177060aa99))
* ui add reads an angular icon's closing tag split across lines ([#268](https://github.com/kirana-style/kirana/pull/268)) ([3bc9d2e](https://github.com/kirana-style/kirana/commit/3bc9d2ec6664abafc45750f807a0ca3a0906c213))
* ui init sets up react router, nuxt and sveltekit ([#276](https://github.com/kirana-style/kirana/pull/276)) ([4bb4345](https://github.com/kirana-style/kirana/commit/4bb434580fa28549717142b7beb40644c73bf1e4))


### Performance

* a large module compiles in time linear in its styles ([#273](https://github.com/kirana-style/kirana/pull/273)) ([0a564c2](https://github.com/kirana-style/kirana/commit/0a564c2205afd78f0835408c3fe5bb8ebb25a2fc))
* an unchanged module is answered before its template is read ([#272](https://github.com/kirana-style/kirana/pull/272)) ([5d5bc0f](https://github.com/kirana-style/kirana/commit/5d5bc0fe5c48053c39f072732d27e370562158ca))


### Documentation

* take the benchmarks of kirana 0.4.0 from kirana-lab ([#270](https://github.com/kirana-style/kirana/pull/270)) ([a5612f6](https://github.com/kirana-style/kirana/commit/a5612f643649f01e5f160b0e7445ef9915f9a38e))
* vite+ in every install block ([#282](https://github.com/kirana-style/kirana/pull/282)) ([5c2e2c6](https://github.com/kirana-style/kirana/commit/5c2e2c6eeaf43fbeaaad22bc6f1e0f2b0e958f2c))

## [0.4.0](https://github.com/kirana-style/kirana/compare/v0.3.7...v0.4.0) (2026-11-06)


### ⚠ BREAKING CHANGES

* a given className wins over an element's own sx per entry ([#243](https://github.com/kirana-style/kirana/pull/243))
* dense class names by default in production builds ([#242](https://github.com/kirana-style/kirana/pull/242))

### Features

* a hover shows the first rules and conditional values and counts the rest ([#265](https://github.com/kirana-style/kirana/pull/265)) ([bb25806](https://github.com/kirana-style/kirana/commit/bb258069413ab11a402d831e5b9dc24fe287184e))
* combobox, toast and radio indicator states for angular primitives ([#257](https://github.com/kirana-style/kirana/pull/257)) ([c82385f](https://github.com/kirana-style/kirana/commit/c82385f7b5b69cba605569106e0e30852654c1bd))
* dense class names by default in production builds ([#242](https://github.com/kirana-style/kirana/pull/242)) ([686601f](https://github.com/kirana-style/kirana/commit/686601fc040bd13c450087dfa4a51b4ae6afa6b4))
* dense names for variable tokens and keyframes ([#248](https://github.com/kirana-style/kirana/pull/248)) ([1dfa4cb](https://github.com/kirana-style/kirana/commit/1dfa4cb52c58191b429b7cd147fd8332dfa3dd47))
* dense value codes per property family ([#254](https://github.com/kirana-style/kirana/pull/254)) ([01fecce](https://github.com/kirana-style/kirana/commit/01fecce5556c8895aedb1c43133008c0b6fa82e4))
* kirana-style migrate css-modules ([#233](https://github.com/kirana-style/kirana/pull/233)) ([be4b798](https://github.com/kirana-style/kirana/commit/be4b7989039d44c7901d0ff6fbe058ed3b2f0a2b))
* kirana-style migrate styled-components ([#232](https://github.com/kirana-style/kirana/pull/232)) ([ae9e53f](https://github.com/kirana-style/kirana/commit/ae9e53fa1ae9f2a2e32093bb055bc8dad801ce69))
* ui installs on svelte, solid and angular, ui build and ui mcp ([#267](https://github.com/kirana-style/kirana/pull/267)) ([e8fc509](https://github.com/kirana-style/kirana/commit/e8fc509501ee056014a23d74431423ac6847e876))


### Bug fixes

* a given className wins over an element's own sx per entry ([#243](https://github.com/kirana-style/kirana/pull/243)) ([46f5947](https://github.com/kirana-style/kirana/commit/46f5947c97c52e7e84b66bc38f35bc9773dec615))
* a spread's class and style reach the sx beside it on svelte and astro ([#251](https://github.com/kirana-style/kirana/pull/251)) ([c5d9392](https://github.com/kirana-style/kirana/commit/c5d9392c9bf88c55fa45fe0334b560d7e72d4011))
* an anchor in a template counts in the linter and every build ([#229](https://github.com/kirana-style/kirana/pull/229)) ([ac54cd2](https://github.com/kirana-style/kirana/commit/ac54cd2d7a03c5d5578223a18f7ce9e48c4a9691))
* angular primitives' enumerated states name their values ([#261](https://github.com/kirana-style/kirana/pull/261)) ([49bcff6](https://github.com/kirana-style/kirana/commit/49bcff61c299fb66975a0e1fb1dda4bd92c05d1c))
* props() and cx() called in a template run ([#245](https://github.com/kirana-style/kirana/pull/245)) ([a326f73](https://github.com/kirana-style/kirana/commit/a326f73dc1d563374841cc100c94071b65e06a96))
* the node binding frees a session without unsafe code ([#258](https://github.com/kirana-style/kirana/pull/258)) ([a2b8301](https://github.com/kirana-style/kirana/commit/a2b830120efca11acc05b96ba474ef69947c0e00))
* unsplittable-shorthand warns once per value in a file ([#241](https://github.com/kirana-style/kirana/pull/241)) ([5d5065a](https://github.com/kirana-style/kirana/commit/5d5065a4d614aff9f61052f289f19ed81e0be27d))


### Performance

* a build asks the engine for a turn's modules in one call ([#256](https://github.com/kirana-style/kirana/pull/256)) ([c64beef](https://github.com/kirana-style/kirana/commit/c64beef5374cf5ac6793e4550be88c0bf7c76bcd))
* allocate with mimalloc in the native engine ([#249](https://github.com/kirana-style/kirana/pull/249)) ([c130e3e](https://github.com/kirana-style/kirana/commit/c130e3e026c6a1d400aedc53aec96bfc8ce42efd))
* cheaper fresh sessions, freed off the main thread ([#253](https://github.com/kirana-style/kirana/pull/253)) ([c39b538](https://github.com/kirana-style/kirana/commit/c39b53882e2a0059f95fe37e7581342cf4a253e8))
* compile each style with fewer allocations ([#247](https://github.com/kirana-style/kirana/pull/247)) ([8f8e07f](https://github.com/kirana-style/kirana/commit/8f8e07fcd541a897f5bcd4e650f2baa5fdf5f986))
* faster dense class names in production builds ([#246](https://github.com/kirana-style/kirana/pull/246)) ([0301af6](https://github.com/kirana-style/kirana/commit/0301af68531cabfc52732f55481b15e876ece0bb))
* hover, inspector and code lens find a style's uses in one pass ([#262](https://github.com/kirana-style/kirana/pull/262)) ([0db076b](https://github.com/kirana-style/kirana/commit/0db076ba7bf342be16160800aab9e43ffbde86b2))
* keep a token module's import without compiling it again ([#240](https://github.com/kirana-style/kirana/pull/240)) ([84dc25b](https://github.com/kirana-style/kirana/commit/84dc25b56e9e3e5412f5e76ac309d50e32823366))
* the language server indexes origins and handles a burst at once ([#264](https://github.com/kirana-style/kirana/pull/264)) ([731d67d](https://github.com/kirana-style/kirana/commit/731d67dade1ba730975adc32922d5ee6e5b65867))
* the session locks less and keys its maps by a path's bytes ([#255](https://github.com/kirana-style/kirana/pull/255)) ([765150c](https://github.com/kirana-style/kirana/commit/765150c8825ac6d3384933110d2543163aacd79c))
* write a shared style's class string once per module ([#250](https://github.com/kirana-style/kirana/pull/250)) ([36d2e47](https://github.com/kirana-style/kirana/commit/36d2e470f442357f0b78ecefeb697b97ba28b16d))


### Documentation

* desktop and mobile apps on electron, tauri, electrobun and capacitor ([#252](https://github.com/kirana-style/kirana/pull/252)) ([5d3aac8](https://github.com/kirana-style/kirana/commit/5d3aac87d915e54b9cc2c54b1f95a880e9bc0395))
* take the benchmarks of kirana 0.3.7 from kirana-lab ([#231](https://github.com/kirana-style/kirana/pull/231)) ([817e80a](https://github.com/kirana-style/kirana/commit/817e80a28eadea2c776599c6e3d769c14a021cbe))


### Dependencies

* bump oxc_diagnostics from 0.155.0 to 0.156.0 in /packages/kirana ([#238](https://github.com/kirana-style/kirana/pull/238)) ([6a08d07](https://github.com/kirana-style/kirana/commit/6a08d074fae3ca583b9caa5b7db76148b8e8a606))
* bump the minor-and-patch group across 1 directory with 3 updates ([#244](https://github.com/kirana-style/kirana/pull/244)) ([b7bd15d](https://github.com/kirana-style/kirana/commit/b7bd15d21d4e7d8a49a4d3d5101321fe938ed333))
* bump the minor-and-patch group with 26 updates ([#239](https://github.com/kirana-style/kirana/pull/239)) ([f6d5da1](https://github.com/kirana-style/kirana/commit/f6d5da11b187a83f88debfb6454d26a1a4c424e0))
* bump the oxc group in /packages/kirana with 7 updates ([#234](https://github.com/kirana-style/kirana/pull/234)) ([4d41b1b](https://github.com/kirana-style/kirana/commit/4d41b1ba252f64522e31205733e9dde0748e9511))
* vite-plus 1.5.0, with vitest 5.1 and oxlint 1.91 ([#260](https://github.com/kirana-style/kirana/pull/260)) ([d9364e8](https://github.com/kirana-style/kirana/commit/d9364e80a264a7bbfe5a26fbb30f9b67e772a272))
* zag docs 1.47.0 and bits-ui 2.20.4 for the state vocabularies ([#259](https://github.com/kirana-style/kirana/pull/259)) ([aea9309](https://github.com/kirana-style/kirana/commit/aea9309318a046413771e3a2954dfc2e5af63f8d))

## [0.3.7](https://github.com/kirana-style/kirana/compare/v0.3.6...v0.3.7) (2026-11-02)


### Features

* a component's physical side that beats a caller's logical one is reported ([#218](https://github.com/kirana-style/kirana/pull/218)) ([863aeb9](https://github.com/kirana-style/kirana/commit/863aeb9bbf7caa853dcb6fa6dfb9b67203a3b9a6))
* kirana-style init sets up vinext, with an example and a guide ([#221](https://github.com/kirana-style/kirana/pull/221)) ([a7df384](https://github.com/kirana-style/kirana/commit/a7df384ae30ded242bd046907dcd4d06ae5b89e5))


### Bug fixes

* a registry item can publish its axis builds without style builds ([#220](https://github.com/kirana-style/kirana/pull/220)) ([56fdcd6](https://github.com/kirana-style/kirana/commit/56fdcd64672ffd090a6825c167e677c933d624ee))
* a style helper that cannot fold is reported, not merged at runtime ([#224](https://github.com/kirana-style/kirana/pull/224)) ([8fa8235](https://github.com/kirana-style/kirana/commit/8fa8235f37e586c5da59228e89d7621a2d89cef9))
* ark ui parts that call another part's getter have their state keys ([#227](https://github.com/kirana-style/kirana/pull/227)) ([41e2a65](https://github.com/kirana-style/kirana/commit/41e2a654de650cd79d8ffc4ca90f2d30f3c2380e))
* ark ui's radio and segment group items have their state keys ([#225](https://github.com/kirana-style/kirana/pull/225)) ([68f070d](https://github.com/kirana-style/kirana/commit/68f070dfd5e2838b9d489f30049e38949aa58d80))
* kirana-style check compiles every framework's components ([#228](https://github.com/kirana-style/kirana/pull/228)) ([78a50ff](https://github.com/kirana-style/kirana/commit/78a50ffa9756b227640338573e732ebab2f59ab0))
* sx in a component's template records anchors and carries resets ([#226](https://github.com/kirana-style/kirana/pull/226)) ([6032bbd](https://github.com/kirana-style/kirana/commit/6032bbd364d87b57d50d918af44ebe767e553530))
* the background shorthand takes a single layer, gradients included ([#223](https://github.com/kirana-style/kirana/pull/223)) ([024653e](https://github.com/kirana-style/kirana/commit/024653e33ffbf85d1e25f33adb07cf02f6283ce0))
* the language server writes a reply larger than the pipe whole ([#212](https://github.com/kirana-style/kirana/pull/212)) ([929994f](https://github.com/kirana-style/kirana/commit/929994fb5569dd8c4036bd1b688d1785c9bcbdff))


### Performance

* a module resolves and reads each import once ([#216](https://github.com/kirana-style/kirana/pull/216)) ([7e481af](https://github.com/kirana-style/kirana/commit/7e481af23a3fee237532684d7d002e73c3cdf7b8))
* a style compiles without repeating work it already did ([#215](https://github.com/kirana-style/kirana/pull/215)) ([f87b030](https://github.com/kirana-style/kirana/commit/f87b0300b890b5eed4ae2fa50960b745e3627905))
* an import the compiler folded away is removed ([#219](https://github.com/kirana-style/kirana/pull/219)) ([4724deb](https://github.com/kirana-style/kirana/commit/4724deb189647856642b3ac39d7f51acb6685660))
* an unchanged module is answered without the engine, and a one-off build watches no files ([#217](https://github.com/kirana-style/kirana/pull/217)) ([b919894](https://github.com/kirana-style/kirana/commit/b919894ee30cabc698420d230cb0f94c72856a95))


### Documentation

* take the benchmarks of kirana 0.3.6 from kirana-lab ([#214](https://github.com/kirana-style/kirana/pull/214)) ([af9c009](https://github.com/kirana-style/kirana/commit/af9c009b8d2433eb2d4b4ba4b71eef4e393dee6e))
* take the benchmarks of kirana 0.3.6 from kirana-lab ([#222](https://github.com/kirana-style/kirana/pull/222)) ([430b667](https://github.com/kirana-style/kirana/commit/430b667e88bf86da6091e3153081bd3ab3d13c39))

## [0.3.6](https://github.com/kirana-style/kirana/compare/v0.3.5...v0.3.6) (2026-10-31)


### Features

* a contextual target may name a class ([#206](https://github.com/kirana-style/kirana/pull/206)) ([e71ff55](https://github.com/kirana-style/kirana/commit/e71ff551e41d0b645c7e00e238b736ab0a54a090))
* diagnostics print as oxc's graphical report, with the source ([#207](https://github.com/kirana-style/kirana/pull/207)) ([cbbdbe5](https://github.com/kirana-style/kirana/commit/cbbdbe5224e31739681576e1d29133122881d764))
* fallback() reads a token, then another, then a value ([#211](https://github.com/kirana-style/kirana/pull/211)) ([6e72f71](https://github.com/kirana-style/kirana/commit/6e72f71274ae0f98fb0fddcb3b2674a10a8d8e90))
* layers.tiers puts each ladder tier in a sub-layer of kirana.atoms ([#172](https://github.com/kirana-style/kirana/pull/172)) ([8bca0d5](https://github.com/kirana-style/kirana/commit/8bca0d55fe9edff698e4de10dcca2c2d4ee61093))
* migrate stylex writes styles as stylex read them ([#193](https://github.com/kirana-style/kirana/pull/193)) ([88a3a42](https://github.com/kirana-style/kirana/commit/88a3a42df4b38cf024e57caf620c05ad82da54ff))
* migrate tailwind reads a design system's conditions and handles ([#204](https://github.com/kirana-style/kirana/pull/204)) ([d753322](https://github.com/kirana-style/kirana/commit/d753322d29c272b1175278d30e480c29094ce40f))
* relation-read-on-anchor, a state read on its own anchor ([#186](https://github.com/kirana-style/kirana/pull/186)) ([3676f00](https://github.com/kirana-style/kirana/commit/3676f000aeaaf00e0aed681e5050390cadc23db1))
* the language server in a browser page, as project.language ([#184](https://github.com/kirana-style/kirana/pull/184)) ([c2d1bec](https://github.com/kirana-style/kirana/commit/c2d1bec0388bf3e430bdb92eb51b80d739b31c20))
* ui flattens each design axis, or keeps every design ([#209](https://github.com/kirana-style/kirana/pull/209)) ([2559372](https://github.com/kirana-style/kirana/commit/2559372d569c8000daf2eb2ebe6cb5df1bcb4e0c))
* ui init and ui preset take --pointer and --rtl ([#202](https://github.com/kirana-style/kirana/pull/202)) ([19859f8](https://github.com/kirana-style/kirana/commit/19859f8eb7fd41e5d7b5ada395af7c0522bc5e5f))


### Bug fixes

* a dev page that loaded an older stylesheet gets the current one ([#187](https://github.com/kirana-style/kirana/pull/187)) ([8ba8538](https://github.com/kirana-style/kirana/commit/8ba853804b1a71f8a47f99babd0c6ad0babe19f7))
* a host reads the package root's config from a folder without one ([#183](https://github.com/kirana-style/kirana/pull/183)) ([47fa994](https://github.com/kirana-style/kirana/commit/47fa994a47339532272485cce2a4105b6704e49b))
* a key or spread decided at runtime is reported where it is written ([#208](https://github.com/kirana-style/kirana/pull/208)) ([2594a25](https://github.com/kirana-style/kirana/commit/2594a255a0f6242c8693fbc86b4e63638ab8fcb9))
* a listed library's components read sx, so it is not reported ([#196](https://github.com/kirana-style/kirana/pull/196)) ([16cc0d4](https://github.com/kirana-style/kirana/commit/16cc0d4fbd38a1e8c99309d38a2049740d45efea))
* a long editor or dev session no longer grows its memory with every edit ([#175](https://github.com/kirana-style/kirana/pull/175)) ([76e8a41](https://github.com/kirana-style/kirana/commit/76e8a412e0e0d3d1fa1d67ccb1004fd02988d073))
* a watch build forgets the tokens a rebuild no longer names ([#180](https://github.com/kirana-style/kirana/pull/180)) ([91bbc81](https://github.com/kirana-style/kirana/commit/91bbc8181f624b53186db9a64f78701e76640e41))
* an optional relation anchored without its readers is not reported ([#181](https://github.com/kirana-style/kirana/pull/181)) ([4acdcf7](https://github.com/kirana-style/kirana/commit/4acdcf76259e425797b912ae088669f85ad359d4))
* base-ui's accordion item, header and panel have closed ([#185](https://github.com/kirana-style/kirana/pull/185)) ([a33889f](https://github.com/kirana-style/kirana/commit/a33889ff0799cc7b6e57b8b7596dd518f738b923))
* removing both logical axes clears a component's physical box ([#200](https://github.com/kirana-style/kirana/pull/200)) ([9b61d15](https://github.com/kirana-style/kirana/commit/9b61d15b397e30f63476c14d11d5e6c2da9e9dee))
* tailwind migration keeps line heights, images and single layers ([#201](https://github.com/kirana-style/kirana/pull/201)) ([a34017c](https://github.com/kirana-style/kirana/commit/a34017cea2ffb6b2560df960d97adfed6e330e4e))
* the utility grammar hints import scales as its default export ([#182](https://github.com/kirana-style/kirana/pull/182)) ([22fca2b](https://github.com/kirana-style/kirana/commit/22fca2b7e39e78b2f9b921a11a25bd64828d1e69))


### Performance

* a build that writes no source maps does not build them ([#176](https://github.com/kirana-style/kirana/pull/176)) ([4d8da10](https://github.com/kirana-style/kirana/commit/4d8da1039e915762767b7399604bf577c48ac44d))
* a dense build without source maps renames chunks in one pass ([#189](https://github.com/kirana-style/kirana/pull/189)) ([4ab17c5](https://github.com/kirana-style/kirana/commit/4ab17c5b31dd693c840868018eaec6e8c9d3a049))
* a style reused from another value is not copied ([#192](https://github.com/kirana-style/kirana/pull/192)) ([a79d1bd](https://github.com/kirana-style/kirana/commit/a79d1bdb95ab1c45fbeaae776f360fe25495f927))
* check places a file's diagnostics without walking it for each one ([#194](https://github.com/kirana-style/kirana/pull/194)) ([a21f5d7](https://github.com/kirana-style/kirana/commit/a21f5d70873485c99d622c0110ac3696dafe5a20))
* declarations compile without parsing longhands or copying plans ([#188](https://github.com/kirana-style/kirana/pull/188)) ([cd39382](https://github.com/kirana-style/kirana/commit/cd393829e0b92c7c41a75ad0bf68b77c89d9812d))
* esbuild, bun, webpack, next and parcel compile modules in parallel ([#195](https://github.com/kirana-style/kirana/pull/195)) ([7961d2e](https://github.com/kirana-style/kirana/commit/7961d2e9df3d7c023680f420485501a012653cc7))
* formatting diagnostics no longer walks the source for each one ([#190](https://github.com/kirana-style/kirana/pull/190)) ([700bea8](https://github.com/kirana-style/kirana/commit/700bea8d93387a268822b98da2e78045dc02bef1))
* merging styles and naming their classes copies and allocates less ([#178](https://github.com/kirana-style/kirana/pull/178)) ([f9fb902](https://github.com/kirana-style/kirana/commit/f9fb902591a08955495a0ff1138255a536b5cb75))
* styles compile and stylesheets are written with less repeated work ([#174](https://github.com/kirana-style/kirana/pull/174)) ([085984a](https://github.com/kirana-style/kirana/commit/085984a0c94f05a6122cfb50d31e79361c6cb693))
* the stylesheet is written from atoms kept in its order ([#179](https://github.com/kirana-style/kirana/pull/179)) ([428dda4](https://github.com/kirana-style/kirana/commit/428dda4e3b44e0417293ea4f1d89f6f8fbb1a09a))
* the stylesheet writes each key's values in order, which compresses better ([#191](https://github.com/kirana-style/kirana/pull/191)) ([4465ca5](https://github.com/kirana-style/kirana/commit/4465ca53f4b178e0674f820a975b76fb2d793441))


### Documentation

* counts from their sources, two readmes, four more checks ([#203](https://github.com/kirana-style/kirana/pull/203)) ([3855e4c](https://github.com/kirana-style/kirana/commit/3855e4c4c6d7d6a10872994d5b3c0232060ffde6))
* every page says what the code does, and two more checks hold it ([#199](https://github.com/kirana-style/kirana/pull/199)) ([6615452](https://github.com/kirana-style/kirana/commit/661545274459072480780f25326018586bcf37d8))
* take the benchmarks of kirana 0.3.5 from kirana-lab ([#177](https://github.com/kirana-style/kirana/pull/177)) ([0920e23](https://github.com/kirana-style/kirana/commit/0920e23fc9614474bce7702a1f8bfe8c3b3b30bd))
* the agent skills say what shipped since 0.3.0 ([#197](https://github.com/kirana-style/kirana/pull/197)) ([8cfc693](https://github.com/kirana-style/kirana/commit/8cfc6938f0808fe2d6e977e5414826544219a4dc))

## [0.3.5](https://github.com/kirana-style/kirana/compare/v0.3.4...v0.3.5) (2026-10-28)


### Features

* a part that anchors a relation can read its own kind beside it ([#163](https://github.com/kirana-style/kirana/pull/163)) ([71131ad](https://github.com/kirana-style/kirana/commit/71131adc72d053b547879b1ebaddbc4f22b012bc))
* add @kirana-style/compiler-browser, the engine in a browser page ([#155](https://github.com/kirana-style/kirana/pull/155)) ([566f300](https://github.com/kirana-style/kirana/commit/566f300bfe33f94f4c51399f1b199b0ae3915b64))
* angular parts merge sx through partSx beside SxDirective ([#167](https://github.com/kirana-style/kirana/pull/167)) ([0138926](https://github.com/kirana-style/kirana/commit/0138926c8249b337682b84f64d1587fb3e2d1740))
* font items, imported by ui add and installed by a preset ([#168](https://github.com/kirana-style/kirana/pull/168)) ([e6dc629](https://github.com/kirana-style/kirana/commit/e6dc62989b81038a6110eb731ccf4fc0b8325c12))
* own() claims an attribute for one component's style ([#169](https://github.com/kirana-style/kirana/pull/169)) ([52f6e52](https://github.com/kirana-style/kirana/commit/52f6e52bb3840521e3fc86ac6b1017aed6a6b8bb))
* style helpers evaluate object.entries, fromEntries and map ([#160](https://github.com/kirana-style/kirana/pull/160)) ([05421b8](https://github.com/kirana-style/kirana/commit/05421b8cccff73fdc0cf57aa288a2606b200eafd))


### Bug fixes

* a relation read compiles in a module that does not import kirana ([#159](https://github.com/kirana-style/kirana/pull/159)) ([cb073a4](https://github.com/kirana-style/kirana/commit/cb073a4aa5f1c5039ed2182a18118d8123d11851))
* an import no style reads is not reported unresolved or cyclic ([#148](https://github.com/kirana-style/kirana/pull/148)) ([40eff25](https://github.com/kirana-style/kirana/commit/40eff2516620feade8130c8a2cf74b3d1b45fd06))
* an import of a file created during a watch session resolves ([#164](https://github.com/kirana-style/kirana/pull/164)) ([afdb700](https://github.com/kirana-style/kirana/commit/afdb7007c9908f7c3f3036e6eaec9cb0d2ac197f))
* angular and ember peer @kirana-style/vite at the release's version ([#157](https://github.com/kirana-style/kirana/pull/157)) ([09d71db](https://github.com/kirana-style/kirana/commit/09d71db1124dc722e54fbcfee70f3a511cfceea4))
* props() and keyframes() are typed as they compile ([#158](https://github.com/kirana-style/kirana/pull/158)) ([b797caa](https://github.com/kirana-style/kirana/commit/b797caa8f040ffc0e0dccfb513b76ef0517e407b))
* removing a whole box removes its logical sides too ([#171](https://github.com/kirana-style/kirana/pull/171)) ([f838ff1](https://github.com/kirana-style/kirana/commit/f838ff1de7c7b31c0c576fcda3394fc27abd5cd5))
* ui init gives a javascript next.js app its tsconfig and typescript ([#149](https://github.com/kirana-style/kirana/pull/149)) ([6eee0fd](https://github.com/kirana-style/kirana/commit/6eee0fdda35deca7ad66721ff12b3791bfba228c))


### Performance

* a dev server and a watch build reuse unchanged transforms ([#170](https://github.com/kirana-style/kirana/pull/170)) ([3eac1cf](https://github.com/kirana-style/kirana/commit/3eac1cfb6a730fae900d6c81ed86b9b5833baf22))
* a style written out in full compiles once a session ([#166](https://github.com/kirana-style/kirana/pull/166)) ([ec84bd3](https://github.com/kirana-style/kirana/commit/ec84bd35af1068fbfe0a6aa52972b70ed2eff05f))
* dense names build the renaming's source map only when the build writes maps ([#161](https://github.com/kirana-style/kirana/pull/161)) ([a655efd](https://github.com/kirana-style/kirana/commit/a655efd0632b97c86190cca95c5ce7b73dd38a88))
* reading a preset's tokens no longer walks the whole preset ([#165](https://github.com/kirana-style/kirana/pull/165)) ([b92775d](https://github.com/kirana-style/kirana/commit/b92775d74d96b8f4b357616937ddc7921ac1c73a))
* the engine loader looks up the c library once per process ([#156](https://github.com/kirana-style/kirana/pull/156)) ([344a932](https://github.com/kirana-style/kirana/commit/344a932ed212900c6cdeb980d135d5c248fd93c2))
* the stylesheet is written from one atom index, not every module's atoms ([#162](https://github.com/kirana-style/kirana/pull/162)) ([6718147](https://github.com/kirana-style/kirana/commit/6718147b0bb444f3d63403047c726d31e823a517))


### Documentation

* take the benchmarks of kirana 0.3.4 from kirana-lab ([#153](https://github.com/kirana-style/kirana/pull/153)) ([f093aa7](https://github.com/kirana-style/kirana/commit/f093aa7a693e38fcc8d252f9e797c775e2321ca1))
* the roadmap lists the products planned beside the compiler ([#154](https://github.com/kirana-style/kirana/pull/154)) ([7806842](https://github.com/kirana-style/kirana/commit/7806842cbd7ebf67efa98131f3343891351df01c))


### Dependencies

* bump the minor-and-patch group with 4 updates ([#151](https://github.com/kirana-style/kirana/pull/151)) ([4bb63be](https://github.com/kirana-style/kirana/commit/4bb63be11279c059c28f33e120b6fc36af06da02))

## [0.3.4](https://github.com/kirana-style/kirana/compare/v0.3.3...v0.3.4) (2026-10-27)


### Features

* conditions.ownAttributes, attributes exclusiveAcross never takes for a library's ([#147](https://github.com/kirana-style/kirana/pull/147)) ([9785e20](https://github.com/kirana-style/kirana/commit/9785e20ab47efe9f38926dfa6b90ed26c207e2bf))
* npx @kirana-style/registry starts a project from nothing, and init leaves one that runs ui ([#139](https://github.com/kirana-style/kirana/pull/139)) ([1bc3ee1](https://github.com/kirana-style/kirana/commit/1bc3ee13b8a202a22dc21b7274f75def34f1caa1))
* relation(name, { optional: true }) for a reader installed without its anchor ([#146](https://github.com/kirana-style/kirana/pull/146)) ([248abd7](https://github.com/kirana-style/kirana/commit/248abd75e9747005037ecd5d3c30e218f4745132))


### Bug fixes

* ark ui's orientation keys name horizontal and vertical ([#145](https://github.com/kirana-style/kirana/pull/145)) ([81fcbd2](https://github.com/kirana-style/kirana/commit/81fcbd27210688393ff4c8f10af2df2824bd8063))
* kirana/diagnostics reads a vue script block under oxlint as its block module ([#136](https://github.com/kirana-style/kirana/pull/136)) ([ad833a2](https://github.com/kirana-style/kirana/commit/ad833a2f7f87db174d519ff83a369289202fd926))
* style helpers fold optional values, in, token comparisons and default parameters ([#144](https://github.com/kirana-style/kirana/pull/144)) ([bc8041c](https://github.com/kirana-style/kirana/commit/bc8041cd455a549b399bc23cf94981e3895dd24f))
* type-only imports close no import cycle, and a value cycle is reported ([#143](https://github.com/kirana-style/kirana/pull/143)) ([f7387b4](https://github.com/kirana-style/kirana/commit/f7387b4676000f293d856281e71f51df5308b618))
* unreachable-entry stays quiet for pairs exclusiveAcross declares ([#137](https://github.com/kirana-style/kirana/pull/137)) ([098ed99](https://github.com/kirana-style/kirana/commit/098ed995cce33e30a0de694365affd4a6dd0a99e))


### Documentation

* take the benchmarks of kirana 0.3.3 from kirana-lab ([#135](https://github.com/kirana-style/kirana/pull/135)) ([cb2f626](https://github.com/kirana-style/kirana/commit/cb2f626fe46cef83c32a49cc6f30008986c0636f))
* take the benchmarks of kirana 0.3.3 from kirana-lab ([#140](https://github.com/kirana-style/kirana/pull/140)) ([f501a26](https://github.com/kirana-style/kirana/commit/f501a264201a86b3ec79b05a6c8d101892df7623))


### Dependencies

* angular build 22.2.4, with its option schemas ([#138](https://github.com/kirana-style/kirana/pull/138)) ([2432806](https://github.com/kirana-style/kirana/commit/2432806c8b594e00413c99dea8da0809a450a82a))
* bump vscode-languageclient from 10.1.2 to 11.0.0 ([#133](https://github.com/kirana-style/kirana/pull/133)) ([32a0374](https://github.com/kirana-style/kirana/commit/32a0374579159b5dc1c05974a98feecf036dd041))

## [0.3.3](https://github.com/kirana-style/kirana/compare/v0.3.2...v0.3.3) (2026-10-25)


### Features

* a registry base names the items only it needs ([#128](https://github.com/kirana-style/kirana/pull/128)) ([dd557c1](https://github.com/kirana-style/kirana/commit/dd557c158d876a2f1d1ff8f6365a89e3bd42c553))
* add @kirana-style/registry with the registry format, schemas, and lockfile ([#118](https://github.com/kirana-style/kirana/pull/118)) ([abcf8bc](https://github.com/kirana-style/kirana/commit/abcf8bc81770850ea0eac4503468528cef747e9c))
* definitions say how each entry was written, with every token it reads ([#117](https://github.com/kirana-style/kirana/pull/117)) ([bcaaf2d](https://github.com/kirana-style/kirana/commit/bcaaf2d66afb4a4c29cb85d342444c28baaa7fc3))
* flattened builds at install, and kirana-style ui preset ([#130](https://github.com/kirana-style/kirana/pull/130)) ([06baff0](https://github.com/kirana-style/kirana/commit/06baff0f0a2164a50aa3d3fb1ace552ae2bb63d1))
* kirana-style ui init, add, outdated, diff, update and remove ([#129](https://github.com/kirana-style/kirana/pull/129)) ([2c870d3](https://github.com/kirana-style/kirana/commit/2c870d3af3af26b2065ee48781b1cd42b8fe2a3f))
* kirana-style ui reads registries: namespaces, urls and headers ([#119](https://github.com/kirana-style/kirana/pull/119)) ([28bd423](https://github.com/kirana-style/kirana/commit/28bd42345622a9a8d7d20b55a59c02eb75c0c88d))
* kirana-style ui view and search ([#126](https://github.com/kirana-style/kirana/pull/126)) ([8069462](https://github.com/kirana-style/kirana/commit/8069462910fcf853e1eb86e58f68c83f0921640b))
* parent() ranks with pseudo-classes, and entries no element can match are left out ([#115](https://github.com/kirana-style/kirana/pull/115)) ([1f7b39d](https://github.com/kirana-style/kirana/commit/1f7b39d24b5c62b69de4080e659d728cd6a49fd1))
* states for bits ui command and scroll area, ark ui field and fieldset ([#114](https://github.com/kirana-style/kirana/pull/114)) ([d3ac169](https://github.com/kirana-style/kirana/commit/d3ac169fcede53e72ff6899c1174c67770b40eca))


### Bug fixes

* kirana.config.ts loads as written in a commonjs package ([#127](https://github.com/kirana-style/kirana/pull/127)) ([e74902b](https://github.com/kirana-style/kirana/commit/e74902ba33509ea62b6d9b628642c8f91205b05f))
* relation-unused follows a relation's exported readers, and trace reads one line's sites ([#112](https://github.com/kirana-style/kirana/pull/112)) ([62f02f1](https://github.com/kirana-style/kirana/commit/62f02f17b24de94bd43cdfd6c42ec5c7cb2776b4))
* the wasi engine loads again, on emnapi 2.0.0-beta.2 ([#120](https://github.com/kirana-style/kirana/pull/120)) ([ab2936a](https://github.com/kirana-style/kirana/commit/ab2936a091b6c6cd7520a7aba21afff06c8a03cf))
* vue parts lint and type-check with usesx, and astro 7 prerenders compiled ([#113](https://github.com/kirana-style/kirana/pull/113)) ([2f193e2](https://github.com/kirana-style/kirana/commit/2f193e2b0baca4098a76c948d3d85db9a031a100))


### Documentation

* take the benchmarks of kirana 0.3.2 from kirana-lab ([#110](https://github.com/kirana-style/kirana/pull/110)) ([641a8d9](https://github.com/kirana-style/kirana/commit/641a8d9be61fe344e8d6463629ccd7a0f75e7c97))


### Dependencies

* bump string_wizard from 1.2.14 to 1.2.15 in /packages/kirana in the minor-and-patch group ([#124](https://github.com/kirana-style/kirana/pull/124)) ([5493e39](https://github.com/kirana-style/kirana/commit/5493e39806b475c4152a35c570bcfbdd21b704eb))
* oxc 0.155 with lone surrogates kept, and the week's updates ([#131](https://github.com/kirana-style/kirana/pull/131)) ([1d50743](https://github.com/kirana-style/kirana/commit/1d507438bfe9d1c1d9ba397619fc81e94792a627))
* update phpunit/phpunit requirement from ~13.3.0 to ~13.3.0 || ~13.4.0 in /packages/kirana/helpers/php ([#122](https://github.com/kirana-style/kirana/pull/122)) ([0b61a05](https://github.com/kirana-style/kirana/commit/0b61a05a10c745c9423f7672ccd19bbb4338fbf0))

## [0.3.2](https://github.com/kirana-style/kirana/compare/v0.3.1...v0.3.2) (2026-10-24)


### Features

* a library api for tools: trace as json, evaluated styles, tailwind lowering ([#101](https://github.com/kirana-style/kirana/pull/101)) ([6c2b245](https://github.com/kirana-style/kirana/commit/6c2b245e7d4254a23ff87c036cbdaefc0a0b7b9d))
* counter styles, two opt-in lint rules, and faster value checks ([#91](https://github.com/kirana-style/kirana/pull/91)) ([0d09464](https://github.com/kirana-style/kirana/commit/0d09464829c021dcd9fe8bf02725536b17f80af2))
* kirana-style ui for the component registry, and a ui config key ([#109](https://github.com/kirana-style/kirana/pull/109)) ([7db6754](https://github.com/kirana-style/kirana/commit/7db67548d35d386b73234e880bca8580e0d1aafc))
* rel.parent(), and a within read on an element that carries its anchor ([#106](https://github.com/kirana-style/kirana/pull/106)) ([6aa0f97](https://github.com/kirana-style/kirana/commit/6aa0f97c28de9d2ed655b4c5a03017247b12472b))
* spacing() and exclusiveAcross() for design systems on several libraries ([#104](https://github.com/kirana-style/kirana/pull/104)) ([ae628b4](https://github.com/kirana-style/kirana/commit/ae628b4980a0f93a35ea0cfd6a456d8e5fbdd2b0))
* states for reka ui, bits ui and angular primitives ([#107](https://github.com/kirana-style/kirana/pull/107)) ([6c730d1](https://github.com/kirana-style/kirana/commit/6c730d1f962f7d26d3fbc6c99a01c83db7b15195))
* the cli reads each path's own config, and says why one fails to load ([#102](https://github.com/kirana-style/kirana/pull/102)) ([43adc8d](https://github.com/kirana-style/kirana/commit/43adc8d58992422f52131627143597037dd12906))
* **vue:** components take sx with kirana's merge, and workspace sfcs hot-reload ([#105](https://github.com/kirana-style/kirana/pull/105)) ([72a5902](https://github.com/kirana-style/kirana/commit/72a590222ccaf06768decc87f6650cfbfc594256))
* warn on a state nested under select, and on translate beside a logical inset ([#103](https://github.com/kirana-style/kirana/pull/103)) ([8e47376](https://github.com/kirana-style/kirana/commit/8e47376440a56f6eb8c79aab1be6ec868d59dd56))


### Bug fixes

* keep compiled libraries out of every vite environment's pre-bundling ([#95](https://github.com/kirana-style/kirana/pull/95)) ([a6b3f42](https://github.com/kirana-style/kirana/commit/a6b3f425ae55c012d2943c8bf4628f285529e30c))
* report unreadable css() arguments, ship only used keyframes, round line heights up ([#98](https://github.com/kirana-style/kirana/pull/98)) ([061135c](https://github.com/kirana-style/kirana/commit/061135ce642f90600adc6db59b8f587500187879))
* retry npm publishes when the registry fails on its own ([#89](https://github.com/kirana-style/kirana/pull/89)) ([fe22251](https://github.com/kirana-style/kirana/commit/fe2225112530bd828336c69390e240e19fea880c))


### Documentation

* cloudflare workers guide, with an example served cold in ci ([#99](https://github.com/kirana-style/kirana/pull/99)) ([9cf6202](https://github.com/kirana-style/kirana/commit/9cf62023083ca60e0e4c225817b5adfa1724ffe2))
* take the benchmarks of kirana 0.3.1 from kirana-lab ([#93](https://github.com/kirana-style/kirana/pull/93)) ([159548c](https://github.com/kirana-style/kirana/commit/159548c8b729380163b195e6cbe4ec9cbb6d0544))

## [0.3.1](https://github.com/kirana-style/kirana/compare/v0.3.0...v0.3.1) (2026-10-22)


### Features

* exclusive states, and ark ui and react aria vocabularies ([#87](https://github.com/kirana-style/kirana/pull/87)) ([0cfe565](https://github.com/kirana-style/kirana/commit/0cfe565cc736743f88d815d77e6e31cf71097dfd))


### Bug fixes

* publish to npm without dist-tag, and three small fixes ([#86](https://github.com/kirana-style/kirana/pull/86)) ([947066c](https://github.com/kirana-style/kirana/commit/947066c201c4c51db6413a1733eb3166aec7b7df))


### Documentation

* resync the public specification ([#88](https://github.com/kirana-style/kirana/pull/88)) ([9ff3a88](https://github.com/kirana-style/kirana/commit/9ff3a883bbff82793ca0fef1f15b8dc184a5d965))
* take the benchmarks of kirana 0.3.0 from kirana-lab ([#83](https://github.com/kirana-style/kirana/pull/83)) ([a783d4f](https://github.com/kirana-style/kirana/commit/a783d4f9c282ed7bd9c1b7d7af6c492b150e38d2))
* the 0.3.0 post, two compare rows, what the benchmarks include ([#85](https://github.com/kirana-style/kirana/pull/85)) ([022b50f](https://github.com/kirana-style/kirana/commit/022b50f25b6d00616cb70b7d1cba234abe8b2ac3))

## [0.3.0](https://github.com/kirana-style/kirana/compare/v0.2.4...v0.3.0) (2026-10-21)


### ⚠ BREAKING CHANGES

* declare a variable token only where something uses it ([#62](https://github.com/kirana-style/kirana/pull/62))

### Features

* component states as condition keys, and values checked by grammar ([#82](https://github.com/kirana-style/kirana/pull/82)) ([2c034e7](https://github.com/kirana-style/kirana/commit/2c034e7b3c1e51f35a120c5af02934e3f3fa5b4e))
* declare a variable token only where something uses it ([#62](https://github.com/kirana-style/kirana/pull/62)) ([811fbdd](https://github.com/kirana-style/kirana/commit/811fbdd5d1276738306eb1e22cca6b5b3a77c92a))
* remix 3, with sx in compiled jsx ([#80](https://github.com/kirana-style/kirana/pull/80)) ([b6e9d12](https://github.com/kirana-style/kirana/commit/b6e9d1284d23e89e70ca7b82ef5eab2ca2378a74))
* **site:** a partners page, the theme in the footer, a new quick start ([#70](https://github.com/kirana-style/kirana/pull/70)) ([9f5552c](https://github.com/kirana-style/kirana/commit/9f5552c91801350ffe641f7482b1807096fed409))
* **site:** quick start pills, full chart comparisons, updated skills ([#72](https://github.com/kirana-style/kirana/pull/72)) ([abc2363](https://github.com/kirana-style/kirana/commit/abc23638a3e47a2daf8b3af89705bb67544dc879))
* **site:** what ci runs on, and a lighter quick start ([#79](https://github.com/kirana-style/kirana/pull/79)) ([5ef3c51](https://github.com/kirana-style/kirana/commit/5ef3c515b880c40fc4735954105b07ed7f4b3439))
* solidstart, vike, waku, vitepress, docusaurus and storybook ([#78](https://github.com/kirana-style/kirana/pull/78)) ([de928d2](https://github.com/kirana-style/kirana/commit/de928d2bb9438e5a02b529ed5aacc69456b32401))
* **ui:** charts on tanstack charts, with the benchmark and scale-curve charts ([#69](https://github.com/kirana-style/kirana/pull/69)) ([e33de7e](https://github.com/kirana-style/kirana/commit/e33de7e3fcb2d0ebe18c54cc2804a011782d47a1))


### Performance

* keep the stylesheet and project diagnostics until something changes ([#65](https://github.com/kirana-style/kirana/pull/65)) ([91b67fa](https://github.com/kirana-style/kirana/commit/91b67fa77f99e714a2485752291139c54900cfd0))
* order atoms within a conflict key so adjacent keys share rules ([#63](https://github.com/kirana-style/kirana/pull/63)) ([42be523](https://github.com/kirana-style/kirana/commit/42be5231df063e5f9cece88a705808515bc13076))
* **site:** load the homepage's chapters below the hero on their own ([#68](https://github.com/kirana-style/kirana/pull/68)) ([5ccf916](https://github.com/kirana-style/kirana/commit/5ccf916d00cb253616650e7146d5d75d8ffefb3b))
* **site:** no software webgl, repository numbers through the worker ([#67](https://github.com/kirana-style/kirana/pull/67)) ([db11850](https://github.com/kirana-style/kirana/commit/db1185057b9048cb7296082318768f5307a9ed2d))
* **site:** prerender pages, split shared chunks, two new scenes ([#66](https://github.com/kirana-style/kirana/pull/66)) ([8e5160e](https://github.com/kirana-style/kirana/commit/8e5160e271970859dddb844e0290005d3cdd797c))


### Dependencies

* bump the minor-and-patch group across 1 directory with 2 updates ([#75](https://github.com/kirana-style/kirana/pull/75)) ([bccbb0c](https://github.com/kirana-style/kirana/commit/bccbb0c42e50915943e53b8c0dc3fc623ad9d5fa))
* bump the minor-and-patch group with 16 updates ([#76](https://github.com/kirana-style/kirana/pull/76)) ([9f4df94](https://github.com/kirana-style/kirana/commit/9f4df947dda37e45e80231fd36203cc08399e903))
* bump the oxc group in /packages/kirana with 7 updates ([#74](https://github.com/kirana-style/kirana/pull/74)) ([7718a1c](https://github.com/kirana-style/kirana/commit/7718a1cc0acb57d6816146ded78b02853b16c928))
* vite-plus 1.3.0, and a licence check for javascript dependencies ([#77](https://github.com/kirana-style/kirana/pull/77)) ([1ab86c3](https://github.com/kirana-style/kirana/commit/1ab86c33205b58ce714a5e605d7f9f0a3c63a4aa))

## [0.2.4](https://github.com/kirana-style/kirana/compare/v0.2.3...v0.2.4) (2026-10-19)


### Performance

* compile each module once in a one-shot build ([#59](https://github.com/kirana-style/kirana/pull/59)) ([df6d014](https://github.com/kirana-style/kirana/commit/df6d014fae6cd5c85a032056b1322db09427aed3))
* compile modules in parallel in vite and rolldown builds ([#60](https://github.com/kirana-style/kirana/pull/60)) ([e2eb29a](https://github.com/kirana-style/kirana/commit/e2eb29a667bd563cee2e2cf20f51a5e1d46f8c0d))


### Documentation

* take the benchmarks of kirana 0.2.3 from kirana-lab ([#57](https://github.com/kirana-style/kirana/pull/57)) ([ab95357](https://github.com/kirana-style/kirana/commit/ab95357157fda97aad33007277c542118c89f5a9))

## [0.2.3](https://github.com/kirana-style/kirana/compare/v0.2.2...v0.2.3) (2026-10-19)


### Features

* opt-in dense class names for production builds ([#56](https://github.com/kirana-style/kirana/pull/56)) ([8de7aa1](https://github.com/kirana-style/kirana/commit/8de7aa1860a3e2d090d46dd8ef7fd5ba74a03c83))
* **site:** show the lab's scale curve on the benchmarks page ([#53](https://github.com/kirana-style/kirana/pull/53)) ([006313d](https://github.com/kirana-style/kirana/commit/006313d61bc0331059b30cfcf2ea6a31c0772ea2))
* **site:** the large-dom table, a homepage chart and visual habits ([#52](https://github.com/kirana-style/kirana/pull/52)) ([7af6734](https://github.com/kirana-style/kirana/commit/7af6734384f71add75ba12fb506aee11a24aa4d3))


### Bug fixes

* **compiler:** let bundlers drop recipe tables resolved at build time ([#55](https://github.com/kirana-style/kirana/pull/55)) ([1a2eb9b](https://github.com/kirana-style/kirana/commit/1a2eb9bd50c549165cd69fc911b15f3a37f40fc7))
* **release:** publish a package only once npm serves what it depends on ([#50](https://github.com/kirana-style/kirana/pull/50)) ([f52fc50](https://github.com/kirana-style/kirana/commit/f52fc50b5043826efbf87a867b2ef0d1aa9b2cae))


### Performance

* **core:** merge each combination of handles once at runtime ([#54](https://github.com/kirana-style/kirana/pull/54)) ([633486f](https://github.com/kirana-style/kirana/commit/633486f3d212ce2a132ccaac046fecf92516c518))

## [0.2.2](https://github.com/kirana-style/kirana/compare/v0.2.1...v0.2.2) (2026-10-16)


### Features

* **site:** show stylex's swc build beside its babel one ([#44](https://github.com/kirana-style/kirana/pull/44)) ([8d7c870](https://github.com/kirana-style/kirana/commit/8d7c870781c66ae9168774072e75c22772d92c40))


### Bug fixes

* **cli:** let doctor and init see a monorepo's shared setup ([#49](https://github.com/kirana-style/kirana/pull/49)) ([34d4e77](https://github.com/kirana-style/kirana/commit/34d4e774c300d817b591bc77f468fac701a353f3))
* **site:** fill the browser tables and add editors and skills to the ecosystem ([#48](https://github.com/kirana-style/kirana/pull/48)) ([16b83c0](https://github.com/kirana-style/kirana/commit/16b83c0dcf054dda5b2cb1d34e60b7a6c382a431))
* **site:** show only the benchmark targets the site names ([#43](https://github.com/kirana-style/kirana/pull/43)) ([7519e55](https://github.com/kirana-style/kirana/commit/7519e552dd9b65fbd81c2d8524614846e1529d1b))
* **vite:** keep a stylesheet change made while vite is still serving it ([#41](https://github.com/kirana-style/kirana/pull/41)) ([1225bf2](https://github.com/kirana-style/kirana/commit/1225bf28e5f10915626c7c9ed0d3502a9c87cdb9))
* **zed:** find the project's kirana-style through package.json ([#47](https://github.com/kirana-style/kirana/pull/47)) ([5bcbe16](https://github.com/kirana-style/kirana/commit/5bcbe16050fea8f60f5ea538c9b924aa8b3bb966))


### Documentation

* take the benchmarks of kirana 0.2.1 from kirana-lab ([#46](https://github.com/kirana-style/kirana/pull/46)) ([0d8b91b](https://github.com/kirana-style/kirana/commit/0d8b91b99027cd494a68d145a6dd651941aeed23))

## [0.2.1](https://github.com/kirana-style/kirana/compare/v0.2.0...v0.2.1) (2026-10-16)


### Features

* deno in kirana-style init and doctor, and doctor finds kirana-style ([#33](https://github.com/kirana-style/kirana/pull/33)) ([3730d82](https://github.com/kirana-style/kirana/commit/3730d827815164ab32e22f09ad739e0b92502ad3))
* **site:** mobile scenes, release changelog, blog and roadmap redesign ([#34](https://github.com/kirana-style/kirana/pull/34)) ([f9330a8](https://github.com/kirana-style/kirana/commit/f9330a8b8788847609bfcd6b5ea2b795ffbc86f9))
* **site:** read every benchmark number from kirana-lab's runs ([#39](https://github.com/kirana-style/kirana/pull/39)) ([718f253](https://github.com/kirana-style/kirana/commit/718f253dd8ef64d95f3299c2256463458283ec20))


### Bug fixes

* compile the scales preset from node_modules without listing it ([#37](https://github.com/kirana-style/kirana/pull/37)) ([12d8b67](https://github.com/kirana-style/kirana/commit/12d8b67f4fc9359a9534af68ea10f51c0a2a637d))
* let the dev example check look again after the page reloads ([#31](https://github.com/kirana-style/kirana/pull/31)) ([8d21bfd](https://github.com/kirana-style/kirana/commit/8d21bfd39d8b95327f346e1bc38ed2e433be1879))
* pin vitest 4 in the qwik example, inside qwik's peer range ([#36](https://github.com/kirana-style/kirana/pull/36)) ([5317eed](https://github.com/kirana-style/kirana/commit/5317eed4f0293b2befe64bbfda00b18601b3d24b))

## [0.2.0](https://github.com/kirana-style/kirana/compare/v0.1.0...v0.2.0) (2026-10-15)


### ⚠ BREAKING CHANGES

* one command name, kirana-style ([#29](https://github.com/kirana-style/kirana/pull/29))

### Features

* **editor:** real editor output on the site, open vsx trusted publishing ([#21](https://github.com/kirana-style/kirana/pull/21)) ([350fa4e](https://github.com/kirana-style/kirana/commit/350fa4ec0d8054a082d6c7dcdae2b5be53f8d98a))
* one command name, kirana-style ([#29](https://github.com/kirana-style/kirana/pull/29)) ([b3f3154](https://github.com/kirana-style/kirana/commit/b3f3154662589dd1bd43fd0ff2341acf4f3df628))
* **site:** paper, ink, scenery and type for one identity ([#27](https://github.com/kirana-style/kirana/pull/27)) ([5da3c6f](https://github.com/kirana-style/kirana/commit/5da3c6f0f1c8cbfdb450b36a6609a3ab4b20e358))
* **site:** reorganise the homepage, product pages and docs ([#28](https://github.com/kirana-style/kirana/pull/28)) ([88b5209](https://github.com/kirana-style/kirana/commit/88b52093488b2aa0112b458ca04b836c83d03954))
* **site:** scenery gradients, logo downloads, pixel k, glass icons ([#25](https://github.com/kirana-style/kirana/pull/25)) ([2953dc1](https://github.com/kirana-style/kirana/commit/2953dc126f47b68257ebfdb33c61992984708c49))


### Bug fixes

* hold emnapi at 2.0.0-alpha.6, the wasi engine fails on the beta ([#26](https://github.com/kirana-style/kirana/pull/26)) ([8aa33e1](https://github.com/kirana-style/kirana/commit/8aa33e1dbccaefa15b87f6487ac0a346bbf6581a))
* settle the ember dev check, resolve code scanning findings ([#23](https://github.com/kirana-style/kirana/pull/23)) ([0c266c8](https://github.com/kirana-style/kirana/commit/0c266c8428c1453892beeeb5f98918cbc0eae6ff))
* **site:** keep syntax colours in the production build ([#22](https://github.com/kirana-style/kirana/pull/22)) ([621f2fc](https://github.com/kirana-style/kirana/commit/621f2fcf67dada773ca66110e295ab7ac5605f56))


### Documentation

* fix the extension's settings table ([#13](https://github.com/kirana-style/kirana/pull/13)) ([457e06d](https://github.com/kirana-style/kirana/commit/457e06d12f9e3b005e0820aab36faac5bf3f80b3))


### Dependencies

* bump the minor-and-patch group across 1 directory with 3 updates ([#19](https://github.com/kirana-style/kirana/pull/19)) ([7ea00ed](https://github.com/kirana-style/kirana/commit/7ea00edcc5cc02b9ab5e41b13f152ae344ea448f))
* emnapi 2.0.0-beta.1, minor and patch updates ([#24](https://github.com/kirana-style/kirana/pull/24)) ([a399fa7](https://github.com/kirana-style/kirana/commit/a399fa78e53dcfd7f41f249ccee1133809e66544))

## [0.1.0](https://github.com/kirana-style/kirana/compare/v0.1.0...v0.1.0) (2026-10-13)


### Features

* kirana goes public — write objects, read classes, ship css ([79732ed](https://github.com/kirana-style/kirana/commit/79732edd5cab419169ab74ad59e1c70053dfa57d))


### Dependencies

* bump the minor-and-patch group in /packages/kirana with 6 updates ([#10](https://github.com/kirana-style/kirana/pull/10)) ([0deaf9f](https://github.com/kirana-style/kirana/commit/0deaf9f3e75ebc377d764c294250bd2577d53844))
* bump the oxc group in /packages/kirana with 7 updates ([#9](https://github.com/kirana-style/kirana/pull/9)) ([a3ca94c](https://github.com/kirana-style/kirana/commit/a3ca94c170b2ca49c9691abf5ad48c3ef4ac8620))
