import { useState, useEffect } from 'react'
import { Search, Filter, Calendar, Trophy, Users, MapPin, Ruler, ChevronDown, ChevronRight } from 'lucide-react'
import { BarChart, Bar, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts'
import { supabase } from '../supabaseClient.js'
import SportShoeIcon from '../components/SportShoeIcon'
import SquareSquareIcon from '../components/SquareSquareIcon'

function MemberResults() {
  const [results, setResults] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [searchTerm, setSearchTerm] = useState('')
  const [eventFilter, setEventFilter] = useState('all')
  const [locationFilter, setLocationFilter] = useState('all')
  const [distanceFilter, setDistanceFilter] = useState('all')
  const [yearFilter, setYearFilter] = useState(new Date().getFullYear().toString())
  const [expandedGroups, setExpandedGroups] = useState({})
  const [expandAll, setExpandAll] = useState(true)

  useEffect(() => {
    const fetchData = async () => {
      try {
        let allResults = []
        let from = 0
        let to = 999
        let hasMore = true
        
        while (hasMore) {
          const { data, error } = await supabase.from('v_member_results').select('*').range(from, to)
          
          if (error) throw error
          
          if (data && data.length > 0) {
            allResults = [...allResults, ...data]
            from = to + 1
            to = from + 999
            if (data.length < 1000) {
              hasMore = false
            }
          } else {
            hasMore = false
          }
        }
        
        setResults(allResults)
        
        // Expand all groups by default
        if (allResults.length > 0) {
          const grouped = allResults.reduce((acc, result) => {
            const eventKey = `${result.event_date}-${result.event_name}-${result.location}`
            if (!acc[eventKey]) {
              acc[eventKey] = { races: {} }
            }
            const raceKey = `${result.race}-${result.distance}`
            acc[eventKey].races[raceKey] = true
            return acc
          }, {})
          
          const allKeys = {}
          Object.keys(grouped).forEach(eventKey => {
            allKeys[eventKey] = true
            Object.keys(grouped[eventKey].races).forEach(raceKey => {
              allKeys[`${eventKey}-${raceKey}`] = true
            })
          })
          setExpandedGroups(allKeys)
        }
        
        setLoading(false)
      } catch (err) {
        console.error('Failed to load member results:', err)
        setError('Failed to load member results')
        setLoading(false)
      }
    }
    fetchData()
  }, [])

  // Get unique values for filters
  const uniqueEvents = [...new Set(results.map(r => r.event_name))].sort()
  const uniqueLocations = [...new Set(results.map(r => r.location))].sort()
  const uniqueDistances = [...new Set(results.map(r => r.distance))].sort()
  const uniqueYears = [...new Set(results.map(r => r.event_date ? r.event_date.split('-')[0] : null))].filter(Boolean).sort().reverse()
  
  // Debug: log all years found
  console.log('Total results:', results.length)
  console.log('Years found:', uniqueYears)

  // Filter results
  const currentYear = new Date().getFullYear().toString()

  // Shared filter logic; `year` is the year to match ('all' for no year restriction)
  const matchesFilters = (result, year) => {
    const matchesSearch = 
      result.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      result.event_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      result.race?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      result.location?.toLowerCase().includes(searchTerm.toLowerCase())
    
    const matchesEvent = eventFilter === 'all' || result.event_name === eventFilter
    const matchesLocation = locationFilter === 'all' || result.location === locationFilter
    const matchesDistance = distanceFilter === 'all' || result.distance === distanceFilter
    const matchesYear = year === 'all' || (result.event_date && result.event_date.startsWith(year))
    
    return matchesSearch && matchesEvent && matchesLocation && matchesDistance && matchesYear
  }

  const filteredResults = results.filter(result => matchesFilters(result, yearFilter))
  // The analytics charts always cover the current year, whatever the year filter says
  const chartResults = results.filter(result => matchesFilters(result, currentYear))

  // Calculate KPIs
  const calculateKPIs = () => {
    const uniqueEvents = new Set(filteredResults.map(r => `${r.event_date}|${r.event_name}`))
    const uniqueRaces = new Set(filteredResults.map(r => `${r.event_date}|${r.event_name}|${r.race}`))
    const uniqueMembers = new Set(filteredResults.map(r => r.name))
    const uniqueDistances = new Set(filteredResults.map(r => r.distance))
    const uniqueLocations = new Set(filteredResults.map(r => r.location))
    
    return {
      events: uniqueEvents.size,
      races: uniqueRaces.size,
      members: uniqueMembers.size,
      distances: uniqueDistances.size,
      locations: uniqueLocations.size
    }
  }

  const kpis = calculateKPIs()

  // ---- Member analytics: current year only (search/event/location/distance filters still apply) ----
  const raceKeyOf = (r) => `${r.event_date}|${r.event_name}|${r.race}`

  // 1. Top race participants: members with the most distinct races
  const topParticipants = (() => {
    const byMember = {}
    chartResults.forEach(r => {
      const name = r.name?.trim()
      if (!name) return
      if (!byMember[name]) byMember[name] = new Set()
      byMember[name].add(raceKeyOf(r))
    })
    return Object.entries(byMember)
      .map(([name, races]) => ({ name, races: races.size }))
      .sort((a, b) => b.races - a.races || a.name.localeCompare(b.name))
      .slice(0, 10)
  })()

  // 2. Participation by month: member entries and distinct members per month
  const monthlyParticipation = (() => {
    const byMonth = {}
    chartResults.forEach(r => {
      if (!r.event_date || !r.name?.trim()) return
      const key = r.event_date.slice(0, 7)
      if (!byMonth[key]) byMonth[key] = { entries: 0, members: new Set() }
      byMonth[key].entries += 1
      byMonth[key].members.add(r.name.trim())
    })
    return Object.keys(byMonth).sort().map(key => {
      const [y, m] = key.split('-').map(Number)
      const label = new Date(y, m - 1, 1).toLocaleString('default', { month: 'short' })
      return {
        month: `${label} '${String(y).slice(-2)}`,
        entries: byMonth[key].entries,
        members: byMonth[key].members.size
      }
    })
  })()

  // 3. Distance mix: member entries by race distance bucket
  const distanceBuckets = [
    { label: 'Unknown', max: 0 },
    { label: 'Under 5K', max: 3.0 },
    { label: '5K', max: 3.3 },
    { label: '5K–10K', max: 6.0 },
    { label: '10K', max: 6.4 },
    { label: '10K–Half', max: 13.0 },
    { label: 'Half Marathon', max: 13.3 },
    { label: 'Half–Marathon', max: 26.0 },
    { label: 'Marathon+', max: Infinity }
  ]
  const distanceMix = (() => {
    const counts = {}
    chartResults.forEach(r => {
      const mi = Number(r.distance_mi) || 0
      const bucket = mi <= 0 ? distanceBuckets[0] : distanceBuckets.slice(1).find(b => mi <= b.max)
      counts[bucket.label] = (counts[bucket.label] || 0) + 1
    })
    return distanceBuckets
      .filter(b => counts[b.label])
      .map(b => ({ name: b.label, value: counts[b.label] }))
  })()
  const PIE_COLORS = ['#3B82F6', '#10b981', '#F59E0B', '#8B5CF6', '#EF4444', '#06B6D4', '#EC4899', '#84CC16', '#94A3B8']
  const chartTooltipProps = {
    contentStyle: { backgroundColor: '#1E293B', border: '1px solid #334155', borderRadius: '8px' },
    itemStyle: { color: '#F8FAFC' },
    labelStyle: { color: '#F8FAFC' }
  }

  // Group results by event and race
  const groupedResults = filteredResults.reduce((acc, result) => {
    const eventKey = `${result.event_date}-${result.event_name}-${result.location}`
    if (!acc[eventKey]) {
      acc[eventKey] = {
        event_date: result.event_date,
        event_name: result.event_name,
        location: result.location,
        url: result.url,
        races: {}
      }
    }
    
    const raceKey = `${result.race}-${result.distance}`
    if (!acc[eventKey].races[raceKey]) {
      acc[eventKey].races[raceKey] = {
        race: result.race,
        distance: result.distance,
        finishers: result.finishers,
        first_place_time: result.first_place_time,
        results: []
      }
    }
    
    acc[eventKey].races[raceKey].results.push(result)
    return acc
  }, {})

  const toggleGroup = (eventKey, raceKey = null) => {
    const key = raceKey ? `${eventKey}-${raceKey}` : eventKey
    setExpandedGroups(prev => ({
      ...prev,
      [key]: !prev[key]
    }))
  }

  const toggleExpandAll = () => {
    const newExpandAll = !expandAll
    setExpandAll(newExpandAll)
    
    if (newExpandAll) {
      const allKeys = {}
      Object.keys(groupedResults).forEach(eventKey => {
        allKeys[eventKey] = true
        Object.keys(groupedResults[eventKey].races).forEach(raceKey => {
          allKeys[`${eventKey}-${raceKey}`] = true
        })
      })
      setExpandedGroups(allKeys)
    } else {
      setExpandedGroups({})
    }
  }

  const handleEventClick = (eventKey) => {
    setExpandedGroups(prev => {
      const isEventExpanded = prev[eventKey]
      const newExpanded = { ...prev, [eventKey]: !isEventExpanded }
      
      if (!isEventExpanded) {
        const eventGroup = groupedResults[eventKey]
        if (eventGroup && eventGroup.races) {
          Object.keys(eventGroup.races).forEach(raceKey => {
            newExpanded[`${eventKey}-${raceKey}`] = true
          })
        }
      }
      
      return newExpanded
    })
  }

  // Age grade is stored as text, usually already with a trailing "%" (e.g. "46.17%"),
  // but some older rows have none. Normalize so exactly one "%" is shown.
  const formatAgeGrade = (value) => {
    if (!value) return 'N/A'
    const text = value.toString().trim().replace(/[%$\s]+$/, '')
    return text ? `${text}%` : 'N/A'
  }

  const formatTime = (time) => {
    if (!time) return 'N/A'
    return time
  }

  if (loading) return <div className="text-center py-12 text-[#94A3B8] animate-fade-in">Loading member results...</div>
  if (error) return <div className="text-center py-12 text-red-400">{error}</div>

  return (
    <div className="animate-fade-in">
      <h1 className="text-5xl font-bold mb-2 text-white">Member Results</h1>
      <p className="text-[#94A3B8] mb-8">
        These analytics are based on the results published in the HTC newsletter and do not reflect all races members have participated.
      </p>

      <div className="grid grid-cols-1 md:grid-cols-5 gap-6 mb-8">
        <div className="card p-6 animate-fade-in" style={{ animationDelay: '0.1s' }}>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-[#94A3B8]">Events</p>
              <p className="text-3xl font-bold text-white">{kpis.events}</p>
            </div>
            <Calendar className="h-8 w-8 text-blue-400" />
          </div>
        </div>
        <div className="card p-6 animate-fade-in" style={{ animationDelay: '0.2s' }}>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-[#94A3B8]">Races</p>
              <p className="text-3xl font-bold text-white">{kpis.races}</p>
            </div>
            <Trophy className="h-8 w-8 text-purple-400" />
          </div>
        </div>
        <div className="card p-6 animate-fade-in" style={{ animationDelay: '0.3s' }}>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-[#94A3B8]">Members</p>
              <p className="text-3xl font-bold text-white">{kpis.members}</p>
            </div>
            <Users className="h-8 w-8 text-green-400" />
          </div>
        </div>
        <div className="card p-6 animate-fade-in" style={{ animationDelay: '0.4s' }}>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-[#94A3B8]">Distances</p>
              <p className="text-3xl font-bold text-white">{kpis.distances}</p>
            </div>
            <Ruler className="h-8 w-8 text-orange-400" />
          </div>
        </div>
        <div className="card p-6 animate-fade-in" style={{ animationDelay: '0.5s' }}>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-[#94A3B8]">Locations</p>
              <p className="text-3xl font-bold text-white">{kpis.locations}</p>
            </div>
            <MapPin className="h-8 w-8 text-red-400" />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
        <div className="card p-6 animate-slide-in">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-2xl font-bold text-white">Top Race Participants <span className="text-[#94A3B8] text-lg font-medium">{currentYear}</span></h2>
            <Trophy className="h-6 w-6 text-yellow-400" />
          </div>
          {topParticipants.length === 0 ? (
            <div className="h-[300px] flex items-center justify-center text-[#94A3B8]">No data</div>
          ) : (
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={topParticipants} layout="vertical" margin={{ left: 8, right: 16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
                <XAxis type="number" allowDecimals={false} stroke="#94A3B8" />
                <YAxis type="category" dataKey="name" width={110} interval={0} tick={{ fontSize: 12 }} stroke="#94A3B8" />
                <Tooltip {...chartTooltipProps} cursor={{ fill: '#334155', opacity: 0.4 }} />
                <Bar dataKey="races" name="Races" fill="#F59E0B" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="card p-6 animate-slide-in">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-2xl font-bold text-white">Participation by Month <span className="text-[#94A3B8] text-lg font-medium">{currentYear}</span></h2>
            <Calendar className="h-6 w-6 text-blue-400" />
          </div>
          {monthlyParticipation.length === 0 ? (
            <div className="h-[300px] flex items-center justify-center text-[#94A3B8]">No data</div>
          ) : (
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={monthlyParticipation}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
                <XAxis dataKey="month" angle={-45} textAnchor="end" height={60} stroke="#94A3B8" />
                <YAxis allowDecimals={false} stroke="#94A3B8" />
                <Tooltip {...chartTooltipProps} cursor={{ fill: '#334155', opacity: 0.4 }} />
                <Legend />
                <Bar dataKey="entries" name="Entries" fill="#3B82F6" radius={[4, 4, 0, 0]} />
                <Bar dataKey="members" name="Members" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="card p-6 animate-slide-in">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-2xl font-bold text-white">Distance Mix <span className="text-[#94A3B8] text-lg font-medium">{currentYear}</span></h2>
            <Ruler className="h-6 w-6 text-orange-400" />
          </div>
          {distanceMix.length === 0 ? (
            <div className="h-[300px] flex items-center justify-center text-[#94A3B8]">No data</div>
          ) : (
            <ResponsiveContainer width="100%" height={300}>
              <PieChart>
                <Pie data={distanceMix} dataKey="value" nameKey="name" innerRadius={55} outerRadius={95} paddingAngle={2} stroke="#0F172A">
                  {distanceMix.map((entry, i) => (
                    <Cell key={entry.name} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip {...chartTooltipProps} />
                <Legend wrapperStyle={{ color: '#94A3B8', fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      <div className="card p-6 mb-6 animate-slide-in">
        <div className="flex gap-4 items-center flex-nowrap">
          <div className="flex-[2] min-w-0 relative">
            <Search className="h-5 w-5 absolute left-3 top-1/2 transform -translate-y-1/2 text-[#94A3B8]" />
            <input
              type="text"
              placeholder="Search name, event, race, or location..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-[#1E293B] border border-[#334155] rounded-lg text-white placeholder-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all"
            />
          </div>
          <div className="relative flex-1 min-w-0">
            <Filter className="h-5 w-5 absolute left-3 top-1/2 transform -translate-y-1/2 text-[#94A3B8]" />
            <select
              value={eventFilter}
              onChange={(e) => setEventFilter(e.target.value)}
              className="w-full truncate pl-10 pr-4 py-2 bg-[#1E293B] border border-[#334155] rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all appearance-none cursor-pointer"
            >
              <option value="all">All Events</option>
              {uniqueEvents.map(event => (
                <option key={event} value={event}>{event}</option>
              ))}
            </select>
          </div>
          <div className="relative flex-1 min-w-0">
            <MapPin className="h-5 w-5 absolute left-3 top-1/2 transform -translate-y-1/2 text-[#94A3B8]" />
            <select
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
              className="w-full truncate pl-10 pr-4 py-2 bg-[#1E293B] border border-[#334155] rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all appearance-none cursor-pointer"
            >
              <option value="all">All Locations</option>
              {uniqueLocations.map(location => (
                <option key={location} value={location}>{location}</option>
              ))}
            </select>
          </div>
          <div className="relative flex-1 min-w-0">
            <Ruler className="h-5 w-5 absolute left-3 top-1/2 transform -translate-y-1/2 text-[#94A3B8]" />
            <select
              value={distanceFilter}
              onChange={(e) => setDistanceFilter(e.target.value)}
              className="w-full truncate pl-10 pr-4 py-2 bg-[#1E293B] border border-[#334155] rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all appearance-none cursor-pointer"
            >
              <option value="all">All Distances</option>
              {uniqueDistances.map(distance => (
                <option key={distance} value={distance}>{distance}</option>
              ))}
            </select>
          </div>
          <div className="relative flex-1 min-w-0">
            <Calendar className="h-5 w-5 absolute left-3 top-1/2 transform -translate-y-1/2 text-[#94A3B8]" />
            <select
              value={yearFilter}
              onChange={(e) => setYearFilter(e.target.value)}
              className="w-full truncate pl-10 pr-4 py-2 bg-[#1E293B] border border-[#334155] rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all appearance-none cursor-pointer"
            >
              <option value="all">All Years</option>
              {uniqueYears.map(year => (
                <option key={year} value={year}>{year}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <div className="flex justify-end mb-4">
        <button
          onClick={toggleExpandAll}
          className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg transition-all"
        >
          {expandAll ? (
            <>
              <ChevronDown className="h-4 w-4" />
              Collapse All
            </>
          ) : (
            <>
              <ChevronRight className="h-4 w-4" />
              Expand All
            </>
          )}
        </button>
      </div>

      <div className="space-y-6 animate-slide-in">
        {Object.keys(groupedResults).length === 0 ? (
          <div className="card p-12 text-center text-[#94A3B8]">No results found</div>
        ) : (
          Object.entries(groupedResults).map(([eventKey, eventGroup]) => {
            const isEventExpanded = expandedGroups[eventKey]
            
            return (
              <div key={eventKey} className="card overflow-hidden">
                <div
                  className="bg-[#0F172A] p-4 cursor-pointer hover:bg-[#1E293B] transition-colors"
                  onClick={() => handleEventClick(eventKey)}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-6">
                      <div className="flex items-center gap-2">
                        <Calendar className="h-5 w-5 text-blue-400" />
                        <span className="text-white font-medium">{eventGroup.event_date}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <SquareSquareIcon className="h-5 w-5 text-purple-400" />
                        {eventGroup.url ? (
                          <a
                            href={eventGroup.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => {
                              e.stopPropagation()
                              handleEventClick(eventKey)
                            }}
                            className="text-white font-bold hover:text-blue-400 transition-colors cursor-pointer"
                          >
                            {eventGroup.event_name}
                          </a>
                        ) : (
                          <span 
                            onClick={(e) => {
                              e.stopPropagation()
                              handleEventClick(eventKey)
                            }}
                            className="text-white font-bold hover:text-blue-400 transition-colors cursor-pointer"
                          >
                            {eventGroup.event_name}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <MapPin className="h-5 w-5 text-red-400" />
                        <span className="text-[#94A3B8]">{eventGroup.location}</span>
                      </div>
                    </div>
                    <span className="text-[#94A3B8]">{isEventExpanded ? <ChevronDown className="h-5 w-5" /> : <ChevronRight className="h-5 w-5" />}</span>
                  </div>
                </div>

                {isEventExpanded && (
                  <div className="divide-y divide-[#334155]">
                    {Object.entries(eventGroup.races).map(([raceKey, raceGroup]) => {
                      const fullRaceKey = `${eventKey}-${raceKey}`
                      const isRaceExpanded = expandedGroups[fullRaceKey]
                      
                      return (
                        <div key={raceKey}>
                          <div
                            className="p-4 cursor-pointer hover:bg-[#1E293B] transition-colors ml-4"
                            onClick={() => toggleGroup(eventKey, raceKey)}
                          >
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-6">
                                <div className="flex items-center gap-2">
                                  <SportShoeIcon className="h-5 w-5 text-yellow-400" />
                                  <span className="text-white font-bold">{raceGroup.race}</span>
                                </div>
                                <div className="flex items-center gap-2">
                                  <Ruler className="h-5 w-5 text-orange-400" />
                                  <span className="text-[#94A3B8]">{raceGroup.distance}</span>
                                </div>
                                <div className="flex items-center gap-2">
                                  <Users className="h-5 w-5 text-green-400" />
                                  <span className="text-[#94A3B8]">{raceGroup.finishers} finishers</span>
                                </div>
                                <div className="flex items-center gap-2">
                                  <Trophy className="h-5 w-5 text-yellow-400" />
                                  <span className="text-[#94A3B8]">First: {formatTime(raceGroup.first_place_time)}</span>
                                </div>
                              </div>
                              <span className="text-[#94A3B8]">{isRaceExpanded ? <ChevronDown className="h-5 w-5" /> : <ChevronRight className="h-5 w-5" />}</span>
                            </div>
                          </div>

                          {isRaceExpanded && (
                            <div className="ml-8 overflow-x-auto">
                              <table className="w-full">
                                <thead className="bg-[#0F172A]">
                                  <tr>
                                    <th className="px-4 py-2 text-left text-xs font-bold text-[#94A3B8] uppercase tracking-wider">Place</th>
                                    <th className="px-4 py-2 text-left text-xs font-bold text-[#94A3B8] uppercase tracking-wider">Name</th>
                                    <th className="px-4 py-2 text-left text-xs font-bold text-[#94A3B8] uppercase tracking-wider">Division</th>
                                    <th className="px-4 py-2 text-left text-xs font-bold text-[#94A3B8] uppercase tracking-wider">Div Place</th>
                                    <th className="px-4 py-2 text-left text-xs font-bold text-[#94A3B8] uppercase tracking-wider">Time</th>
                                    <th className="px-4 py-2 text-left text-xs font-bold text-[#94A3B8] uppercase tracking-wider">Pace</th>
                                    <th className="px-4 py-2 text-left text-xs font-bold text-[#94A3B8] uppercase tracking-wider">Age Grade</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-[#334155]">
                                  {raceGroup.results.map((result, index) => (
                                    <tr key={index} className="hover:bg-[#334155] transition-colors">
                                      <td className="px-4 py-2 whitespace-nowrap text-sm text-white font-bold">
                                        {result.race_place || 'N/A'}
                                      </td>
                                      <td className="px-4 py-2 whitespace-nowrap text-sm text-white font-medium">
                                        {result.name || 'N/A'}
                                      </td>
                                      <td className="px-4 py-2 whitespace-nowrap text-sm text-[#94A3B8]">
                                        {result.division || 'N/A'}
                                      </td>
                                      <td className="px-4 py-2 whitespace-nowrap text-sm text-white">
                                        {result.division_place || 'N/A'}
                                      </td>
                                      <td className="px-4 py-2 whitespace-nowrap text-sm text-white font-medium">
                                        {formatTime(result.time)}
                                      </td>
                                      <td className="px-4 py-2 whitespace-nowrap text-sm text-[#94A3B8]">
                                        {result.pace || 'N/A'}
                                      </td>
                                      <td className="px-4 py-2 whitespace-nowrap text-sm text-white">
                                        {formatAgeGrade(result.age_grade)}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}

export default MemberResults
