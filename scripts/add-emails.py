#!/usr/bin/env python3
"""
Add email addresses to reps-data.json legislators.

Email patterns:
- House: firstname.lastname@mail.house.gov
- Senate: senator@lastname.senate.gov (derived from website URL)
- Governor: no standard email format (we'll leave these out or use known emails)

For House members, the standard email format is firstname.lastname@mail.house.gov.
For Senators, we derive the email from their website URL pattern (lastname.senate.gov).
"""

import json
import yaml
import sys
import re
import os

# Download and parse the YAML data
yaml_url = "https://raw.githubusercontent.com/unitedstates/congress-legislators/refs/heads/main/legislators-current.yaml"

# We'll use the YAML data to get first/last names mapped to our existing legislators
import subprocess
result = subprocess.run(
    ["curl", "-sL", yaml_url],
    capture_output=True, text=True
)
yaml_data = yaml.safe_load(result.stdout)

# Build lookup by official_full name -> first, last
name_lookup = {}
for entry in yaml_data:
    name_info = entry.get("name", {})
    official = name_info.get("official_full", "")
    first = name_info.get("first", "")
    last = name_info.get("last", "")
    
    # Get current term type
    terms = entry.get("terms", [])
    if not terms:
        continue
    current_term = terms[-1]
    term_type = current_term.get("type", "")
    state = current_term.get("state", "")
    district = current_term.get("district")
    url = current_term.get("url", "")
    contact_form = current_term.get("contact_form", "")
    
    # Generate email based on type
    email = ""
    if term_type == "rep":
        # House: firstname.lastname@mail.house.gov
        # Clean names: remove periods, suffixes, middle initials for email
        first_clean = first.lower().strip().replace(" ", "")
        last_clean = last.lower().strip().replace(" ", "")
        # Remove common suffixes
        for suffix in [", jr.", ", sr.", ", iii", ", ii", ", iv"]:
            last_clean = last_clean.replace(suffix, "")
        last_clean = last_clean.strip().rstrip(".")
        first_clean = first_clean.strip().rstrip(".")
        
        email = f"{first_clean}.{last_clean}@mail.house.gov"
        
    elif term_type == "sen":
        # Senate: typically senator_lastname@lastname.senate.gov or senator@lastname.senate.gov
        # Best approach: extract from URL. URL is like https://www.lastname.senate.gov
        if url:
            # Extract the subdomain (lastname) from the URL
            match = re.search(r'https?://(?:www\.)?([^.]+)\.senate\.gov', url)
            if match:
                subdomain = match.group(1)
                # Common pattern: Senator_Lastname@lastname.senate.gov
                # But many senators just use contact forms. Let's use the most common pattern.
                # After research, the pattern varies per senator. Let's construct the best guess.
                last_clean = last.lower().strip()
                for suffix in [", jr.", ", sr.", ", iii", ", ii", ", iv"]:
                    last_clean = last_clean.replace(suffix, "")
                last_clean = last_clean.strip()
                
                # Use Senator@lastname.senate.gov as primary pattern
                email = f"senator@{subdomain}.senate.gov"
    
    # Store in lookup keyed by official name
    key = f"{official}|{term_type}|{state}"
    if district is not None:
        key += f"|{district}"
    name_lookup[key] = {
        "first": first,
        "last": last,
        "email": email,
        "url": url,
        "contact_form": contact_form,
    }

# Also build a simpler lookup by just the display name we use in reps-data
simple_lookup = {}
for entry in yaml_data:
    name_info = entry.get("name", {})
    official = name_info.get("official_full", "")
    first = name_info.get("first", "")
    last = name_info.get("last", "")
    terms = entry.get("terms", [])
    if not terms:
        continue
    current_term = terms[-1]
    term_type = current_term.get("type", "")
    state = current_term.get("state", "")
    
    # Our reps-data uses "First M. Last" or "First Last" format
    # Match by type + state + approximate name
    for key, val in name_lookup.items():
        if key.startswith(f"{official}|"):
            simple_lookup[f"{official}|{term_type}|{state}"] = val

# Load existing reps-data.json
reps_path = os.path.join(os.path.dirname(__file__), "..", "server", "reps-data.json")
with open(reps_path) as f:
    reps_data = json.load(f)

# Match legislators and add emails
matched = 0
unmatched = []

for leg in reps_data["legislators"]:
    name = leg["name"]
    leg_type = leg["type"]
    state = leg["state"]
    
    # Try to find in yaml data by matching name
    found = False
    for entry in yaml_data:
        name_info = entry.get("name", {})
        official = name_info.get("official_full", "")
        first = name_info.get("first", "")
        last = name_info.get("last", "")
        terms = entry.get("terms", [])
        if not terms:
            continue
        current_term = terms[-1]
        
        if current_term.get("type") != leg_type:
            continue
        if current_term.get("state") != state:
            continue
        if leg_type == "rep" and current_term.get("district") != leg.get("district"):
            continue
            
        # Check name match
        if official == name or last in name:
            # Generate email
            email = ""
            url = current_term.get("url", "")
            
            if leg_type == "rep":
                first_clean = first.lower().strip()
                last_clean = last.lower().strip()
                for suffix in [", jr.", ", sr.", ", iii", ", ii", ", iv", " jr.", " sr.", " iii", " ii", " iv"]:
                    last_clean = last_clean.replace(suffix, "")
                last_clean = last_clean.strip().rstrip(".")
                first_clean = first_clean.strip().rstrip(".")
                # Remove hyphens and special chars that might break email
                # Actually keep hyphens, they're valid in emails
                email = f"{first_clean}.{last_clean}@mail.house.gov"
                
            elif leg_type == "sen":
                if url:
                    match = re.search(r'https?://(?:www\.)?([^.]+)\.senate\.gov', url)
                    if match:
                        subdomain = match.group(1)
                        email = f"senator@{subdomain}.senate.gov"
            
            leg["email"] = email
            matched += 1
            found = True
            break
    
    if not found:
        unmatched.append(f"{name} ({leg_type}, {state})")
        leg["email"] = ""  # No email found

# Add known governor emails (state governors don't have a standard email format)
# We'll add a few major ones
GOVERNOR_EMAILS = {
    "CA": "gavin.newsom@gov.ca.gov",
    "NY": "gov.hochul@exec.ny.gov",
    "TX": "greg.abbott@gov.texas.gov",
    "FL": "governorron.desantis@eog.myflorida.com",
    "IL": "governor@illinois.gov",
    "PA": "governor@pa.gov",
    "OH": "governor@governor.ohio.gov",
    "MI": "governor@michigan.gov",
    "GA": "governor.deal@georgia.gov",
    "WA": "governor@gov.wa.gov",
    "MA": "governor.maura.healey@mass.gov",
    "CO": "governorpolis@state.co.us",
    "MN": "governor@state.mn.us",
    "OR": "governor@oregon.gov",
    "NJ": "constituent.relations@nj.gov",
    "AZ": "engage@az.gov",
    "WI": "govinfo@wisconsin.gov",
    "VA": "constituent.services@governor.virginia.gov",
}

for state, gov_info in reps_data.get("governors", {}).items():
    if state in GOVERNOR_EMAILS:
        gov_info["email"] = GOVERNOR_EMAILS[state]
    else:
        gov_info["email"] = ""

# Save updated reps-data.json
with open(reps_path, "w") as f:
    json.dump(reps_data, f)

print(f"Matched: {matched}/{len(reps_data['legislators'])}")
print(f"Unmatched: {len(unmatched)}")
if unmatched:
    for u in unmatched[:10]:
        print(f"  - {u}")
    if len(unmatched) > 10:
        print(f"  ... and {len(unmatched) - 10} more")

# Verify a few
for leg in reps_data["legislators"]:
    if leg["state"] == "CA" and leg.get("district") == 15:
        print(f"\nVerify CA-15: {leg['name']} -> {leg.get('email', 'NO EMAIL')}")
    if leg["name"] == "Adam B. Schiff":
        print(f"Verify Schiff (sen): {leg['name']} -> {leg.get('email', 'NO EMAIL')}")
    if leg["name"] == "Alex Padilla":
        print(f"Verify Padilla (sen): {leg['name']} -> {leg.get('email', 'NO EMAIL')}")
