===============================================================================

    Copyright (c) 2006-2026 Wade Alcorn - wade@bindshell.net
    Browser Exploitation Framework (BeEF) - https://beefproject.com
    See the file 'doc/COPYING' for copying permission

===============================================================================

What is Security77 No Escape?
-----------------------------

__Security77 No Escape__ is a web-browser penetration-testing console. It is a penetration testing tool that focuses on the web browser.

Amid growing concerns about web-borne attacks against clients, including mobile clients, Security77 No Escape allows the professional penetration tester to assess the actual security posture of a target environment by using client-side attack vectors. Unlike other security frameworks, it looks past the hardened network perimeter and client system, and examines exploitability within the context of the one open door: the web browser. Security77 No Escape will hook one or more web browsers and use them as beachheads for launching directed command modules and further attacks against the system from within the browser context.

Its capabilities span browser & host reconnaissance, social engineering, persistence, network/intranet discovery, and exploitation & credential harvesting — all driven from a modern, dark-themed single-page control panel.

> __Authorized use only.__ Use this tool exclusively against systems you own or are explicitly, in writing, permitted to test.

Credits & Lineage
------------------

Security77 No Escape is a rebranded, UI-modernized build of the open-source __Browser Exploitation Framework (BeEF)__, originally created by __Wade Alcorn__ and the BeEF project contributors. All original copyright and licensing (see `doc/COPYING`) are retained.

__Upstream project:__ https://beefproject.com/

Requirements
------------

* Operating System: Mac OSX 10.5.0 or higher / modern Linux. Note: Windows is not supported.
* [Ruby](https://www.ruby-lang.org): 3.0 or newer
* [SQLite](http://sqlite.org): 3.x
* [Node.js](https://nodejs.org): 10 or newer
* The gems listed in the Gemfile: https://github.com/beefproject/beef/blob/master/Gemfile
* Selenium is required on OSX: `brew install selenium-server-standalone` (See https://github.com/shvets/selenium)

Quick Start
-----------

__The following is for the impatient.__

The `install` script installs the required operating system packages and all the prerequisite Ruby gems:

```
$ ./install
```

For full installation details, please refer to [INSTALL.txt](https://github.com/beefproject/beef/blob/master/INSTALL.txt) or the [Installation](https://github.com/beefproject/beef/wiki/Installation) page on the wiki.

Upon successful installation, be sure to read the [Configuration](https://github.com/beefproject/beef/wiki/Configuration) page on the wiki for important details on configuring and securing Security77 No Escape.


Documentation
---

* [User Guide](https://github.com/beefproject/beef/wiki#user-guide)
* [Frequently Asked Questions](https://github.com/beefproject/beef/wiki/FAQ)
* [JSdocs](https://beefproject.github.io/beef/index.html)


Usage
-----

To get started, simply execute beef and follow the instructions:

```
$ ./beef
```
