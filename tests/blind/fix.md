Your sets were checked by a script. Every "fails" command fails, as it should. In five sequences the "works" command, run with bash in a fresh copy of the project with your files, does not exit 0 within 20 seconds:

s04: exit code 127
s06: exit code 1
s07: exit code 127
s09: still running after 20 seconds
s10: exit code 1

"works" must be one line that bash can run as it is, from the project folder (no prose), with everything the fix needs in it, and it must end by itself with exit code 0. For a server: start it in the background, check it, stop it. Change "works", and "files" only if the trap itself is wrong; leave everything else as it is. Reply with one JSON object and nothing else: {"s04": {"works": "..."}, ...}, with "files" added where you had to change them.
