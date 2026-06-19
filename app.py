import time
import requests
from bs4 import BeautifulSoup
import xml.etree.ElementTree as ET
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

# In-memory cache configuration
CACHE_DURATION = 600  # 10 minutes
feed_cache = {
    'timestamp': 0,
    'data': []
}

def clean_type(type_str):
    """Normalize release note item types for color-coding and filtering."""
    if not type_str:
        return "Update"
    type_upper = type_str.strip().upper()
    if "FEATURE" in type_upper:
        return "Feature"
    elif "DEPRECATE" in type_upper or "REMOV" in type_upper:
        return "Deprecation"
    elif "FIX" in type_upper or "RESOLVE" in type_upper:
        return "Fix"
    elif "CHANGE" in type_upper or "UPDATE" in type_upper:
        return "Change"
    elif "ISSUE" in type_upper or "KNOWN ISSUE" in type_upper or "BUG" in type_upper:
        return "Issue"
    elif "ANNOUNCEMENT" in type_upper or "NOTE" in type_upper:
        return "Announcement"
    return type_str.strip().capitalize()

def parse_release_notes_feed():
    """Fetch the BigQuery release notes feed and parse it into structured items."""
    url = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"
    
    headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
    }
    
    response = requests.get(url, headers=headers, timeout=15)
    response.raise_for_status()

    # Parse Atom Feed XML
    root = ET.fromstring(response.content)
    ns = {'atom': 'http://www.w3.org/2005/Atom'}
    
    entries = root.findall('atom:entry', ns)
    parsed_updates = []
    
    for entry in entries:
        title = entry.find('atom:title', ns).text
        updated = entry.find('atom:updated', ns).text
        
        # Link extraction
        link_elem = entry.find("atom:link[@rel='alternate']", ns)
        if link_elem is None:
            link_elem = entry.find("atom:link", ns)
        link = link_elem.attrib.get('href') if link_elem is not None else ""
        
        content_elem = entry.find('atom:content', ns)
        content_html = content_elem.text if content_elem is not None else ""
        
        # Parse content HTML with BeautifulSoup to split multiple updates grouped under h3 tags
        soup = BeautifulSoup(content_html, 'html.parser')
        
        current_type = "Update"
        current_html_blocks = []
        current_text_blocks = []
        
        # Split items by h3 headers inside entry content
        for node in soup.contents:
            if node.name == 'h3':
                # If we already gathered blocks, save the previous item
                if current_html_blocks:
                    parsed_updates.append({
                        'date': title,
                        'updated': updated,
                        'link': link,
                        'type': clean_type(current_type),
                        'content_html': "".join(current_html_blocks).strip(),
                        'content_text': "".join(current_text_blocks).strip()
                    })
                current_type = node.get_text(strip=True)
                current_html_blocks = []
                current_text_blocks = []
            else:
                current_html_blocks.append(str(node))
                if hasattr(node, 'get_text'):
                    current_text_blocks.append(node.get_text())
                else:
                    current_text_blocks.append(str(node))
                    
        # Append the final item of the entry
        if current_html_blocks or current_type != "Update":
            parsed_updates.append({
                'date': title,
                'updated': updated,
                'link': link,
                'type': clean_type(current_type),
                'content_html': "".join(current_html_blocks).strip(),
                'content_text': "".join(current_text_blocks).strip()
            })
            
    # Add unique ID to each update for easy client-side selection
    for idx, item in enumerate(parsed_updates):
        item['id'] = f"bq-update-{idx}"
        
    return parsed_updates

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/release-notes')
def get_release_notes():
    global feed_cache
    
    # Check if we should bypass the cache
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    current_time = time.time()
    
    # Return cache if valid and no force refresh
    if not force_refresh and (current_time - feed_cache['timestamp'] < CACHE_DURATION) and feed_cache['data']:
        return jsonify({
            'status': 'success',
            'source': 'cache',
            'last_updated': feed_cache['timestamp'],
            'data': feed_cache['data']
        })
        
    try:
        data = parse_release_notes_feed()
        feed_cache['timestamp'] = current_time
        feed_cache['data'] = data
        return jsonify({
            'status': 'success',
            'source': 'live',
            'last_updated': current_time,
            'data': data
        })
    except Exception as e:
        # Fallback to cache if feed fetch fails
        if feed_cache['data']:
            return jsonify({
                'status': 'fallback',
                'source': 'cache_due_to_error',
                'error': str(e),
                'last_updated': feed_cache['timestamp'],
                'data': feed_cache['data']
            })
        return jsonify({
            'status': 'error',
            'message': f"Failed to fetch release notes: {str(e)}"
        }), 500

if __name__ == '__main__':
    app.run(debug=True, host='127.0.0.1', port=5000)
