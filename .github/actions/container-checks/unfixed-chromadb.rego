package trivy

import rego.v1

# The AI service embeds ChromaDB through PersistentClient.
# Keep these findings blocking as soon as Trivy lists a fixed version.
default ignore := false

ignore if {
    input.PkgName == "chromadb"
    input.VulnerabilityID in {"CVE-2026-45829", "CVE-2026-45833"}
    object.get(input, "FixedVersion", "") == ""
}
