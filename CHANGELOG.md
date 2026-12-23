# Changelog

All notable changes to this project will be documented in this file. See [commit-and-tag-version](https://github.com/absolute-version/commit-and-tag-version) for commit guidelines.

## [26.12.2](https://github.com/haxtheweb/waypoint-schema/compare/v26.12.0...v26.12.2) (2026-12-23)


### Features

* a preview endpoint ([2242219](https://github.com/haxtheweb/waypoint-schema/commit/224221957bcc802d26fe24b586725458f5b89481))
* **conformance:** read the supplier file and check every Waypoint in it ([63fcf0f](https://github.com/haxtheweb/waypoint-schema/commit/63fcf0fbd612ce0fa03cbf6ad3a7b9a09c12f56c))
* destination and access on a Waypoint ([b5d4244](https://github.com/haxtheweb/waypoint-schema/commit/b5d4244246d13c52d27f8ad8aab60eb06039e41e)), closes [#3422](https://github.com/haxtheweb/waypoint-schema/issues/3422)
* optional build.isolated in the definition ([16ae7e8](https://github.com/haxtheweb/waypoint-schema/commit/16ae7e87d6be85f1bb1c4f0e4997195d46f0ea05))
* optional job steps, counts and times ([147fcb9](https://github.com/haxtheweb/waypoint-schema/commit/147fcb980e78519740ec9ed5b1cbea84f792e572)), closes [haxtheweb/issues#3465](https://github.com/haxtheweb/issues/issues/3465) [#3460](https://github.com/haxtheweb/waypoint-schema/issues/3460)
* optional platform release in the health answer ([bb1b042](https://github.com/haxtheweb/waypoint-schema/commit/bb1b0422921842d2d573d0036ee5904968090e41))
* plugins on a launch: what a host offers, what the person agreed to, what came of it ([69873ca](https://github.com/haxtheweb/waypoint-schema/commit/69873ca523e75fb66072f3d67238e1450145be31))
* **trust:** malicious recalls, lab suppliers, supplier keys, shared manifest ([0581d2a](https://github.com/haxtheweb/waypoint-schema/commit/0581d2a66681efbf7fb59f86e493dc7b55aab5c9)), closes [haxtheweb/lab-schema#1](https://github.com/haxtheweb/lab-schema/issues/1)
* **trust:** trust list version 2, one list for every kind of supplier ([3c8eee9](https://github.com/haxtheweb/waypoint-schema/commit/3c8eee992bbcb0fe8ca7d02b9b45422aebb171fb)), closes [haxtheweb/issues#3449](https://github.com/haxtheweb/issues/issues/3449)
* Waypoint suppliers, cookieless, visitor sign-in, syndication and continuous sending ([4820048](https://github.com/haxtheweb/waypoint-schema/commit/4820048864e69903562175c4be80c1d5016bc93e))
* waypoint-validate bin for definitions and supplier files ([2d2d2a6](https://github.com/haxtheweb/waypoint-schema/commit/2d2d2a6611d4a92f5e34781f665020a8f5625312))


### Bug Fixes

* preview rule only fires when preview is declared; loopback sign-in for terminals ([ca1afb7](https://github.com/haxtheweb/waypoint-schema/commit/ca1afb75e021011164d369b4794d2ff85b582db0)), closes [#7](https://github.com/haxtheweb/waypoint-schema/issues/7) [#8](https://github.com/haxtheweb/waypoint-schema/issues/8) [haxtheweb/issues#3422](https://github.com/haxtheweb/issues/issues/3422)

## 26.12.0 (2026-12-04)
