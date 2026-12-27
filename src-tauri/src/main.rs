// Ohne das öffnet Windows neben dem Programm ein Konsolenfenster
#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]

fn main() {
    schreiber_lib::run()
}
