"""The desktop program's replay folders (21.12.2026, BACKLOG 209), read from shell/BullbaShell.cs.

The program takes from outside only what the feature needs: an existing .wotreplay path (the command line, a file the
browser gives for a drop on the window) and a folder picked in the system's folder window; the other folder's handle the
page gets is READ ONLY; the self-test asks the replay folders' question and judges the answer.
"""
import re
import unittest
from pathlib import Path

CS = (Path(__file__).resolve().parents[1] / 'shell' / 'BullbaShell.cs').read_text(encoding='utf-8')


def block(start, end):
    i = CS.index(start)
    return CS[i:CS.index(end, i)]


class ShellReplays(unittest.TestCase):
    def test_command_line_takes_only_an_existing_replay(self):
        parse = block('public static Options Parse', 'public string PageFile')
        self.assertIn('EndsWith(".wotreplay")', parse)
        self.assertIn('if (IsReplay(full)) o.Open = full;', parse)
        self.assertIn('o.Page = "replays"', parse)
        is_replay = block('public static bool IsReplay', 'public static Options Parse')
        self.assertIn('File.Exists(p)', is_replay)
        self.assertIn('".wotreplay", StringComparison.OrdinalIgnoreCase', is_replay)

    def test_messages_and_their_answers(self):
        on_message = block('void OnMessage', 'void PostReplays')
        self.assertIn('"do\\":\\"(state|game|other|pick)\\""', on_message)
        self.assertIn('"bullbaShell\\":\\"drop\\""', on_message)
        # the drop's path is the browser's File object's, checked as a replay; never a path written by the page
        drop = on_message[on_message.index('"bullbaShell\\":\\"drop\\""'):]
        self.assertIn('as CoreWebView2File', drop)
        self.assertIn('Options.IsReplay(path)', drop)
        self.assertNotIn('Regex', drop.split('else if (test')[0])
        # the folder window runs after the handler, not inside it
        self.assertIn('BeginInvoke(new MethodInvoker(delegate { PickFolder(id); }))', on_message)

    def test_other_folder_handle_is_read_only(self):
        post = block('void PostReplays', 'void OpenReplay')
        self.assertIn('CreateWebFileSystemDirectoryHandle(other, CoreWebView2FileSystemHandlePermission.ReadOnly)', post)
        self.assertNotIn('ReadWrite', post)
        self.assertIn('"{\\"bullbaReplays\\":1', post)

    def test_choice_is_kept_and_selftest_keeps_its_own(self):
        self.assertIn('Path.Combine(Home, "replays-folder.txt")', CS)
        self.assertIn('"bullba-shell-selftest-replays-"', CS)
        self.assertRegex(CS, r'FOS_PICKFOLDERS|PICK_FOLDERS = 0x20')

    def test_selftest_judges_the_replay_folders(self):
        judge = block('public static bool Judge', '\n    }\n}')
        for word in ('replaysAnswer', 'replaysOpen', 'replaysRead', 'replaysWrite', 'replaysFileBytes'):
            self.assertIn(word, judge)
        self.assertIn("bullbaShell: 'replays'", CS)


if __name__ == '__main__':
    unittest.main()
