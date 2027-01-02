// For a process that stands for the person's own terminal: a test has none to give.
require('node:tty').isatty = () => true;
