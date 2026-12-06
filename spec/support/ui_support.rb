#
# Copyright (c) 2006-2026 Wade Alcorn - wade@bindshell.net
# Browser Exploitation Framework (BeEF) - https://beefproject.com
# See the file 'doc/COPYING' for copying permission
#
# Capybara/Selenium helpers for driving the Security77 No Escape control panel.
# NOTE: the modern single-page UI replaces the former ExtJS tree. These helpers
# target the new DOM:
#   * hooked browsers : .hb-item   (contain the IP/OS text)
#   * tabs            : .tab       (Getting Started / Details / Logs / Commands)
#   * module groups   : .cat       (header .cat-h, toggled open/closed)
#   * module leaves   : .mod-item  (contain the module name)
#
require 'rspec'
require 'rest-client'
require 'spec/support/constants.rb'

def start_beef_and_hook_browser()
    reset_beef_db
    pid = start_beef_server_and_wait

    begin
        beef_session = BeefTest.login
        hooked_browser = BeefTest.new_victim

        expect(hooked_browser).not_to be_nil
        expect(hooked_browser).to be_a(Capybara::Session)

        expect(beef_session).not_to be_nil
        expect(beef_session).to be_a(Capybara::Session)
        expect(beef_session).to have_content('Hooked Browsers', wait: PAGE_LOAD_TIMEOUT)

        navigate_to_hooked_browser(beef_session)

        open_commands_tab(beef_session)

        return pid, beef_session, hooked_browser
    rescue => e
        # If setup fails, cleanup the server before re-raising
        stop_beef_server(pid)
        raise e
    end
end

def stop_beef_and_unhook_browser(pid, beef_session, hooked_browser)
    stop_beef_server(pid)
    beef_session.driver.browser.close if beef_session
    hooked_browser.driver.browser.close if hooked_browser
end

# Open one of the main tabs (Getting Started / Details / Logs / Commands).
def click_tab(session, tab_name)
    expect(session).to have_css('.tab', text: tab_name, wait: PAGE_LOAD_TIMEOUT)
    session.all('.tab').find { |t| t.text.strip.start_with?(tab_name) }.click
end

def open_commands_tab(session)
    click_tab(session, 'Commands')
    expect(session).to have_css('.cmd-layout', wait: PAGE_LOAD_TIMEOUT)
end

def navigate_to_hooked_browser(session, hooked_browser_text = nil)
    expect(session).to have_content('Hooked Browsers', wait: PAGE_LOAD_TIMEOUT)

    hooked_browser_text = '127.0.0.1' if hooked_browser_text.nil?
    expect(session).to have_content(hooked_browser_text, wait: BROWSER_HOOKING_TIMEOUT)

    # click the hooked-browser row in the sidebar
    session.find('.hb-item', text: hooked_browser_text, match: :first, wait: PAGE_LOAD_TIMEOUT).click

    # once selected, the per-browser tabs (incl. Commands) become available
    expect(session).to have_css('.tab', text: 'Commands', wait: PAGE_LOAD_TIMEOUT)
end

# Top-level group label for a module category (array categories are grouped by
# their first element in the new UI; deeper levels show as a sub-label).
def top_category(category)
    category.is_a?(Array) ? category.first : category
end

def find_category(session, category_name)
    session.all('.cat', wait: PAGE_LOAD_TIMEOUT).find do |cat|
        header = cat.first('.cat-h')
        header && header.text.strip.start_with?(category_name)
    end
end

def expand_category(session, category_name)
    cat = find_category(session, category_name)
    expect(cat).not_to be_nil
    cat.first('.cat-h').click unless cat[:class].to_s.include?('open')
end

def navigate_to_category(session, category_name = nil)
    expect(category_name).not_to be_nil
    expect(category_name).to be_a(String)
    open_commands_tab(session) unless session.has_css?('.cmd-layout')
    expect(session).to have_content(category_name, wait: PAGE_LOAD_TIMEOUT)
    expand_category(session, category_name)
end

def expand_category_tree(session, category, module_name = nil)
    open_commands_tab(session) unless session.has_css?('.cmd-layout')
    expand_category(session, top_category(category))
    expect(session).to have_content(module_name, wait: PAGE_LOAD_TIMEOUT) unless module_name.nil?
end

def collapse_category_tree(session, category)
    cat = find_category(session, top_category(category))
    return if cat.nil?
    cat.first('.cat-h').click if cat[:class].to_s.include?('open')
end

def click_on_module(session, category, module_name)
    # expand the owning category so the module leaf is visible
    expand_category_tree(session, category, module_name)

    # click the module leaf by name
    expect(session).to have_css('.mod-item', text: module_name, wait: PAGE_LOAD_TIMEOUT)
    leaf = session.all('.mod-item').find { |m| m.text.strip.start_with?(module_name) }
    expect(leaf).not_to be_nil
    leaf.click
end
