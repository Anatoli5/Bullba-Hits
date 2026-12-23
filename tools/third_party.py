"""Third-party .wotmod packages shipped next to ours so the hangar panel works on a standalone install.

Both are MIT (Andrii Andruschyshyn) and designed to be bundled: ModsList's README says "Add ModsList as a
distribution to your mod", and ModsList itself requires OpenWG Gameface. The files are not in the repository;
they sit in work/third-party/ (fetched from the official releases) and every build verifies them by hash.
The installers add each one only when the game's mods folder holds no version of that package, in any subfolder
(a modpack puts them where it likes), and never remove it on uninstall.

Every client version has to be confirmed here (WORKS_ON): 1.7.9 / 1.1.6 did not start on 2.4.1.0 (gui/impl/gen_utils.pyc
gone from the client), the packages were left out quietly from 1.02 (13.10.2026) and stayed out for two months although
new ones had come out on 21.09 - the user found it on 23.12. So collect() refuses a client that is not listed: see that
the panel button shows in the hangar of the new client (or take the authors' new release), then add the client.
ModsList 1.8.0 / Gameface 1.2.2: made for 2.4.1+, run on the owner's 2.4.2.2; the files are byte for byte the ones of the
ModsList v1.8.0 release (md5 against gitlab.com, 23.12.2026).
"""
import hashlib
from pathlib import Path

import client_version

ROOT = Path(__file__).resolve().parent.parent
FOLDER = ROOT / 'work' / 'third-party'
PACKAGES = (
    # (file name, SHA-256, source)
    ('me.poliroid.modslistapi_1.8.0.wotmod', 'c6e4a1d9476b0195c3b4fab392cf5d68c00f1d02fd79e29bd7424ebda88b498c',
     'https://gitlab.com/wot-public-mods/mods-list/-/releases'),
    ('net.openwg.gameface_1.2.2.wotmod', '2bb65f28663e3ab34b5a1102a1bbd1f6e17a65e1f6a898a8645c4ab732b50184',
     'https://gitlab.com/openwg/wot.gameface/-/releases'),
)
WORKS_ON = ('2.4.2.2',)   # the clients the pinned builds are known to start on


def package_prefix(name):
    """'net.openwg.gameface_' of net.openwg.gameface_1.2.2.wotmod: how any version of the package begins."""
    return name.rpartition('_')[0] + '_'


def collect():
    """Return the verified package paths, or raise with what is missing and where it comes from, or that nobody has
    confirmed them on this client yet."""
    paths = []
    if client_version.VERSION not in WORKS_ON:
        raise ValueError('The hangar button (ModsList, OpenWG Gameface) is not confirmed on client ' + client_version.VERSION +
                         ': see tools/third_party.py')
    for name, sha256, source in PACKAGES:
        path = FOLDER / name
        if not path.is_file():
            raise FileNotFoundError('Missing ' + str(path) + '; download it from ' + source + ' (SHA-256 ' + sha256 + ')')
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        if digest != sha256:
            raise ValueError(name + ' does not match the pinned SHA-256: ' + digest)
        paths.append(path)
    return paths
