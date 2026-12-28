#!/bin/sh
set -eu

echo 'Operational Mac build blocked.' >&2
echo 'Device-only Keychain access requires Apple-provisioned signing.' >&2
echo 'The ad-hoc helper returned errSecMissingEntitlement (-34018).' >&2
echo 'Keep the private portfolio disabled until signing and live verification pass.' >&2
exit 2
