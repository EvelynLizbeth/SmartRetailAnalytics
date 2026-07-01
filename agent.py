from .agents.intent_agent import intent_agent
from .agents.sql_agent import sql_agent
from .agents.motor_agent import motor_agent
from .agents.orchestrator_agent import orchestrator_agent

#root_agent = intent_agent
#root_agent = sql_agent
#root_agent = motor_agent

root_agent = orchestrator_agent
#root_agent = sql_agent