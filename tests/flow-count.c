// Count kernel-reported flow states without exporting addresses or ports.
#include <stdio.h>
#include <string.h>
int main(void) {
    char line[8192];
    unsigned hw = 0, sw = 0, other = 0;
    while (fgets(line, sizeof line, stdin)) {
        if (!strchr(line, '\n') && !feof(stdin)) return 2;
        if (strstr(line, "[HW_OFFLOAD]")) ++hw;
        else if (strstr(line, "[OFFLOAD]")) ++sw;
        else ++other;
    }
    if (ferror(stdin)) return 1;
    printf("hardware=%u software=%u other=%u\n", hw, sw, other);
    return 0;
}
