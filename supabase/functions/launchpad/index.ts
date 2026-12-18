import {database, handle} from './handler.js'
const store = database(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
Deno.serve((req: Request) => handle(req,store))
